import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  createExamSchema,
  publishExamSchema,
  sendBackExamSchema,
} from '@/lib/validation';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const isStaff =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'SCHOOL_OWNER' ||
    user.role === 'ADMIN_CLERK' ||
    user.role === 'TEACHER';

  const { searchParams } = new URL(req.url);
  const includeSummary = searchParams.get('includeSummary') === 'true' && isStaff;

  const exams = await prisma.exam.findMany({
    where: {
      school_id: user.schoolId,
      ...(isStaff ? {} : { is_published: true }),
    },
    orderBy: { created_at: 'desc' },
  });

  if (!includeSummary) {
    return NextResponse.json({ exams });
  }

  const [totalClasses, totalStudents, allMarks] = await Promise.all([
    prisma.class.count({ where: { school_id: user.schoolId } }),
    prisma.student.count({ where: { school_id: user.schoolId, is_active: true } }),
    prisma.mark.findMany({
      where: {
        school_id: user.schoolId,
        exam_id: { in: exams.map((e) => e.id) },
      },
      select: {
        exam_id: true,
        student_id: true,
        student: { select: { class_id: true } },
      },
    }),
  ]);

  const classMap = new Map<string, Set<string>>();
  const studentMap = new Map<string, Set<string>>();
  for (const m of allMarks) {
    let cs = classMap.get(m.exam_id);
    if (!cs) {
      cs = new Set<string>();
      classMap.set(m.exam_id, cs);
    }
    cs.add(m.student.class_id);

    let ss = studentMap.get(m.exam_id);
    if (!ss) {
      ss = new Set<string>();
      studentMap.set(m.exam_id, ss);
    }
    ss.add(m.student_id);
  }

  return NextResponse.json({
    exams: exams.map((exam) => ({
      ...exam,
      marksSummary: {
        classesEntered: classMap.get(exam.id)?.size ?? 0,
        totalClasses,
        studentsEntered: studentMap.get(exam.id)?.size ?? 0,
        totalStudents,
      },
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

  const body = await req.json();
  const parsed = createExamSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid exam payload' },
      { status: 400 }
    );
  }

  const exam = await prisma.exam.create({
    data: {
      school_id: user.schoolId,
      name: parsed.data.name,
      academic_year: parsed.data.academicYear,
      is_published: false,
    },
  });

  return NextResponse.json({ exam }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  // Only SCHOOL_OWNER / SUPER_ADMIN can publish, unpublish, or send back exams (ADMIN_CLERK -> 403)
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (body?.action === 'SEND_BACK') {
    const parsedSendBack = sendBackExamSchema.safeParse(body);
    if (!parsedSendBack.success) {
      return NextResponse.json(
        {
          error:
            parsedSendBack.error.issues[0]?.message ||
            'Invalid send-back payload',
        },
        { status: 400 }
      );
    }

    const existing = await prisma.exam.findFirst({
      where: { id: parsedSendBack.data.examId, school_id: user.schoolId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Exam not found' }, { status: 404 });
    }

    const updated = await prisma.exam.update({
      where: { id: existing.id },
      data: {
        is_published: false,
        review_note: parsedSendBack.data.reviewNote,
        sent_back_at: new Date(),
      },
    });
    return NextResponse.json({ exam: updated });
  }

  const parsed = publishExamSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid payload' },
      { status: 400 }
    );
  }

  const existing = await prisma.exam.findFirst({
    where: { id: parsed.data.examId, school_id: user.schoolId },
  });

  if (!existing) {
    return NextResponse.json({ error: 'Exam not found' }, { status: 404 });
  }

  const updated = await prisma.exam.update({
    where: { id: existing.id },
    data: {
      is_published: parsed.data.isPublished,
      ...(parsed.data.isPublished
        ? { review_note: null, sent_back_at: null }
        : {}),
    },
  });

  return NextResponse.json({ exam: updated });
}
