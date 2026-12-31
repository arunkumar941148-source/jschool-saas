import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createExamSchema, publishExamSchema } from '@/lib/validation';

export async function GET() {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const isStaff =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'SCHOOL_OWNER' ||
    user.role === 'ADMIN_CLERK' ||
    user.role === 'TEACHER';

  const exams = await prisma.exam.findMany({
    where: {
      school_id: user.schoolId,
      ...(isStaff ? {} : { is_published: true }),
    },
    orderBy: { created_at: 'desc' },
  });

  return NextResponse.json({ exams });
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
  // Only SCHOOL_OWNER / SUPER_ADMIN can publish or unpublish exams (ADMIN_CLERK -> 403)
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const body = await req.json();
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
    data: { is_published: parsed.data.isPublished },
  });

  return NextResponse.json({ exam: updated });
}
