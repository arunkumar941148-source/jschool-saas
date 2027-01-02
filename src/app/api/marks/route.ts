import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { marksUpsertSchema } from '@/lib/validation';
import { redis } from '@/lib/redis';
import { getTodayIstDate } from '@/lib/academicYear';
import {
  canEditSubjectMarks,
  canViewConsolidatedMarksheet,
  getTeacherAccessibleClassIds,
} from '@/lib/teacherAcl';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
    'TEACHER',
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const examId = searchParams.get('examId');
  const classId = searchParams.get('classId');

  if (!examId || !classId) {
    return NextResponse.json(
      { error: 'examId and classId are required' },
      { status: 400 }
    );
  }

  const [exam, cls] = await Promise.all([
    prisma.exam.findFirst({ where: { id: examId, school_id: user.schoolId } }),
    prisma.class.findFirst({ where: { id: classId, school_id: user.schoolId } }),
  ]);

  if (!exam || !cls) {
    return NextResponse.json(
      { error: 'Exam or class not found' },
      { status: 404 }
    );
  }

  let canViewConsolidated = true;
  let editableSubjectIds: Set<string> | null = null;

  if (user.role === 'TEACHER') {
    const todayIst = getTodayIstDate();
    const [accessible, canConsolidated, myMappings] = await Promise.all([
      getTeacherAccessibleClassIds(user.schoolId, user.userId, todayIst),
      canViewConsolidatedMarksheet(user, classId, todayIst),
      prisma.subjectTeacherMapping.findMany({
        where: {
          school_id: user.schoolId,
          class_id: classId,
          teacher_id: user.userId,
        },
        select: { subject_id: true },
      }),
    ]);

    if (!accessible.includes(classId)) {
      return NextResponse.json(
        { error: 'Forbidden: Class not assigned to teacher.' },
        { status: 403 }
      );
    }

    canViewConsolidated = canConsolidated;
    editableSubjectIds = new Set(myMappings.map((m) => m.subject_id));
  }

  // On My Subject Entry, TEACHERS see ONLY their personally mapped subjects
  // (Class Teachers inspect all other subjects via the separate Consolidated tab).
  const isTeacherScoped = user.role === 'TEACHER' && editableSubjectIds !== null;
  const subjectFilter = isTeacherScoped
    ? { id: { in: Array.from(editableSubjectIds!) } }
    : {};

  const [students, subjects, marks] = await Promise.all([
    prisma.student.findMany({
      where: { school_id: user.schoolId, class_id: classId, is_active: true },
      orderBy: { roll_no: 'asc' },
      select: {
        id: true,
        roll_no: true,
        admission_no: true,
        full_name: true,
        share_token: true,
      },
    }),
    prisma.subject.findMany({
      where: { school_id: user.schoolId, class_id: classId, ...subjectFilter },
      orderBy: { name: 'asc' },
    }),
    prisma.mark.findMany({
      where: {
        school_id: user.schoolId,
        exam_id: examId,
        student: { class_id: classId },
        ...(isTeacherScoped
          ? { subject_id: { in: Array.from(editableSubjectIds!) } }
          : {}),
      },
      select: {
        student_id: true,
        subject_id: true,
        marks_obtained: true,
        max_marks: true,
        remarks: true,
      },
    }),
  ]);

  return NextResponse.json({
    exam,
    class: cls,
    canViewConsolidated,
    students,
    subjects: subjects.map((s) => ({
      ...s,
      isEditableByMe:
        user.role !== 'TEACHER' ||
        (editableSubjectIds ? editableSubjectIds.has(s.id) : false),
    })),
    marks: marks.map((m) => ({
      ...m,
      marks_obtained: Number(m.marks_obtained),
      max_marks: Number(m.max_marks),
    })),
  });
}

async function handleMarksUpsert(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
    'TEACHER',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const parsed = marksUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid marks payload' },
        { status: 400 }
      );
    }

    const { examId, classId, entries } = parsed.data;
    const [exam, cls] = await Promise.all([
      prisma.exam.findFirst({ where: { id: examId, school_id: user.schoolId } }),
      prisma.class.findFirst({ where: { id: classId, school_id: user.schoolId } }),
    ]);

    if (!exam || !cls) {
      return NextResponse.json(
        { error: 'Exam or class not found' },
        { status: 404 }
      );
    }

    const uniqueSubjectIds = Array.from(new Set(entries.map((e) => e.subjectId)));
    const subjects = await prisma.subject.findMany({
      where: {
        id: { in: uniqueSubjectIds },
        school_id: user.schoolId,
        class_id: classId,
      },
      select: { id: true },
    });

    if (subjects.length !== uniqueSubjectIds.length) {
      return NextResponse.json(
        { error: 'Invalid subject(s) for this school/class' },
        { status: 403 }
      );
    }

    // Strict marks-entry boundary: every subject MUST pass canEditSubjectMarks
    for (const subjectId of uniqueSubjectIds) {
      const allowed = await canEditSubjectMarks(user, classId, subjectId);
      if (!allowed) {
        return NextResponse.json(
          {
            error:
              'Forbidden: You can only edit marks for subjects personally mapped to you.',
          },
          { status: 403 }
        );
      }
    }

    const uniqueStudentIds = Array.from(new Set(entries.map((e) => e.studentId)));
    const validStudents = await prisma.student.findMany({
      where: {
        id: { in: uniqueStudentIds },
        school_id: user.schoolId,
        class_id: classId,
      },
      select: { id: true, share_token: true },
    });

    if (validStudents.length !== uniqueStudentIds.length) {
      return NextResponse.json(
        { error: 'Invalid student(s) for this school/class' },
        { status: 403 }
      );
    }

    await prisma.$transaction(
      entries.map((entry) =>
        prisma.mark.upsert({
          where: {
            exam_id_student_id_subject_id: {
              exam_id: examId,
              student_id: entry.studentId,
              subject_id: entry.subjectId,
            },
          },
          update: {
            marks_obtained: entry.marksObtained,
            max_marks: entry.maxMarks,
            remarks: entry.remarks ?? null,
          },
          create: {
            school_id: user.schoolId,
            exam_id: examId,
            student_id: entry.studentId,
            subject_id: entry.subjectId,
            marks_obtained: entry.marksObtained,
            max_marks: entry.maxMarks,
            remarks: entry.remarks ?? null,
          },
        })
      )
    );

    try {
      if (redis.status === 'ready') {
        const keys = validStudents
          .filter((s) => Boolean(s.share_token))
          .map((s) => `parent:${s.share_token}`);
        if (keys.length > 0) await redis.del(...keys);
      }
    } catch {
      // Non-blocking
    }

    return NextResponse.json({ ok: true, count: entries.length });
  } catch (err) {
    console.error('[Marks upsert] error:', err);
    return NextResponse.json(
      { error: 'Failed to save marks' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return handleMarksUpsert(req);
}

export async function PATCH(req: NextRequest) {
  return handleMarksUpsert(req);
}
