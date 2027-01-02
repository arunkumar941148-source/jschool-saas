import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { subjectMappingSchema } from '@/lib/validation';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const teacherId = searchParams.get('teacherId');
  const classId = searchParams.get('classId');

  const mappings = await prisma.subjectTeacherMapping.findMany({
    where: {
      school_id: user.schoolId,
      ...(teacherId ? { teacher_id: teacherId } : {}),
      ...(classId ? { class_id: classId } : {}),
    },
    include: {
      class: { select: { id: true, name: true, section: true } },
      subject: { select: { id: true, name: true, max_marks: true } },
      teacher: { select: { id: true, full_name: true, login_code: true } },
    },
    orderBy: [{ class: { name: 'asc' } }, { class: { section: 'asc' } }, { subject: { name: 'asc' } }],
  });

  return NextResponse.json({
    mappings: mappings.map((m) => ({
      id: m.id,
      classId: m.class.id,
      className: m.class.name,
      section: m.class.section,
      subjectId: m.subject.id,
      subjectName: m.subject.name,
      maxMarks: m.subject.max_marks,
      teacherId: m.teacher.id,
      teacherName: m.teacher.full_name,
      teacherLoginCode: m.teacher.login_code,
    })),
  });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const parsed = subjectMappingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid subject mapping payload' },
        { status: 400 }
      );
    }

    const { teacherId, classId, subjectId } = parsed.data;

    const [teacher, cls, subject] = await Promise.all([
      prisma.user.findFirst({
        where: {
          id: teacherId,
          school_id: user.schoolId,
          role: 'TEACHER',
          is_permanently_dismissed: false,
        },
        select: { id: true, full_name: true, login_code: true },
      }),
      prisma.class.findFirst({
        where: { id: classId, school_id: user.schoolId },
        select: { id: true, name: true, section: true },
      }),
      prisma.subject.findFirst({
        where: { id: subjectId, class_id: classId, school_id: user.schoolId },
        select: { id: true, name: true },
      }),
    ]);

    if (!teacher) {
      return NextResponse.json({ error: 'Teacher not found' }, { status: 404 });
    }
    if (!cls) {
      return NextResponse.json({ error: 'Class not found' }, { status: 404 });
    }
    if (!subject) {
      return NextResponse.json(
        { error: 'Subject not found for this class/school' },
        { status: 404 }
      );
    }

    const mapping = await prisma.subjectTeacherMapping.upsert({
      where: {
        school_id_class_id_subject_id_teacher_id: {
          school_id: user.schoolId,
          class_id: classId,
          subject_id: subjectId,
          teacher_id: teacherId,
        },
      },
      update: {},
      create: {
        school_id: user.schoolId,
        class_id: classId,
        subject_id: subjectId,
        teacher_id: teacherId,
        assigned_by: user.userId,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        mapping: {
          id: mapping.id,
          teacherId: teacher.id,
          teacherName: teacher.full_name,
          teacherLoginCode: teacher.login_code,
          classId: cls.id,
          className: cls.name,
          section: cls.section,
          subjectId: subject.id,
          subjectName: subject.name,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[Subject Mapping POST] error:', err);
    return NextResponse.json(
      { error: 'Failed to create subject mapping' },
      { status: 500 }
    );
  }
}
