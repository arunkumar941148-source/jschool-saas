import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getTodayIstDate } from '@/lib/academicYear';
import { canViewConsolidatedMarksheet } from '@/lib/teacherAcl';
import { roundPercentage } from '@/lib/calculations';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
    'TEACHER',
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const classId = searchParams.get('classId');
  const examId = searchParams.get('examId');

  if (!classId || !examId) {
    return NextResponse.json(
      { error: 'classId and examId are required' },
      { status: 400 }
    );
  }

  const [cls, exam] = await Promise.all([
    prisma.class.findFirst({
      where: { id: classId, school_id: user.schoolId },
      select: { id: true, name: true, section: true },
    }),
    prisma.exam.findFirst({
      where: { id: examId, school_id: user.schoolId },
      select: { id: true, name: true, academic_year: true, is_published: true },
    }),
  ]);

  if (!cls || !exam) {
    return NextResponse.json(
      { error: 'Class or exam not found' },
      { status: 404 }
    );
  }

  const allowed = await canViewConsolidatedMarksheet(
    user,
    classId,
    getTodayIstDate()
  );
  if (!allowed) {
    return NextResponse.json(
      {
        error:
          'Forbidden: Only the active Class Teacher (or Principal/Clerk) can view the consolidated marksheet.',
      },
      { status: 403 }
    );
  }

  const [students, subjects, marks, myMappings] = await Promise.all([
    prisma.student.findMany({
      where: { school_id: user.schoolId, class_id: classId, is_active: true },
      orderBy: { roll_no: 'asc' },
      select: { id: true, roll_no: true, admission_no: true, full_name: true },
    }),
    prisma.subject.findMany({
      where: { school_id: user.schoolId, class_id: classId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, max_marks: true },
    }),
    prisma.mark.findMany({
      where: {
        school_id: user.schoolId,
        exam_id: examId,
        student: { class_id: classId },
      },
      select: {
        student_id: true,
        subject_id: true,
        marks_obtained: true,
        max_marks: true,
        remarks: true,
      },
    }),
    user.role === 'TEACHER'
      ? prisma.subjectTeacherMapping.findMany({
          where: {
            school_id: user.schoolId,
            class_id: classId,
            teacher_id: user.userId,
          },
          select: { subject_id: true },
        })
      : Promise.resolve([]),
  ]);

  const editableSubjectIds = new Set(myMappings.map((m) => m.subject_id));
  const markMap = new Map(
    marks.map((m) => [
      `${m.student_id}::${m.subject_id}`,
      {
        marksObtained: Number(m.marks_obtained),
        maxMarks: Number(m.max_marks),
        remarks: m.remarks,
      },
    ])
  );

  const isStaffEditor =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'SCHOOL_OWNER' ||
    user.role === 'ADMIN_CLERK';

  const rows = students.map((st) => {
    let totalObtained = 0;
    let totalMax = 0;
    const subjectMarks: Record<
      string,
      { marksObtained: number; maxMarks: number } | null
    > = {};

    for (const sub of subjects) {
      const m = markMap.get(`${st.id}::${sub.id}`) ?? null;
      if (m) {
        subjectMarks[sub.id] = {
          marksObtained: m.marksObtained,
          maxMarks: m.maxMarks,
        };
        totalObtained += m.marksObtained;
        totalMax += m.maxMarks;
      } else {
        subjectMarks[sub.id] = null;
      }
    }

    return {
      studentId: st.id,
      rollNo: st.roll_no,
      admissionNo: st.admission_no,
      fullName: st.full_name,
      subjectMarks,
      totalObtained,
      totalMax,
      percentage: totalMax > 0 ? roundPercentage((totalObtained / totalMax) * 100) : 0,
    };
  });

  return NextResponse.json({
    class: cls,
    exam,
    subjects: subjects.map((sub) => ({
      id: sub.id,
      name: sub.name,
      maxMarks: sub.max_marks,
      isEditableByMe: isStaffEditor || editableSubjectIds.has(sub.id),
    })),
    rows,
  });
}
