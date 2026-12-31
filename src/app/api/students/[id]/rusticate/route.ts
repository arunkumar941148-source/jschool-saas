import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { studentRusticationSchema } from '@/lib/validation';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid student id' }, { status: 400 });
  }

  const body = await req.json();
  const parsed = studentRusticationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || 'Invalid rustication payload',
      },
      { status: 400 }
    );
  }

  const student = await prisma.student.findFirst({
    where: { id, school_id: user.schoolId },
    select: { id: true },
  });

  if (!student) {
    return NextResponse.json({ error: 'Student not found' }, { status: 404 });
  }

  const { mode, from, to, reason } = parsed.data;
  if (mode === 'TEMPORARY' && (!from || !to)) {
    return NextResponse.json(
      { error: 'Start and end dates are required for temporary rustication.' },
      { status: 400 }
    );
  }
  if (mode === 'TEMPORARY' && from && to && from > to) {
    return NextResponse.json(
      { error: 'End date must be on or after start date.' },
      { status: 400 }
    );
  }

  const data =
    mode === 'PERMANENT'
      ? {
          is_permanently_rusticated: true,
          rusticated_from: null,
          rusticated_to: null,
          rustication_reason:
            reason?.trim() || 'Permanently rusticated by Principal',
        }
      : mode === 'TEMPORARY'
      ? {
          is_permanently_rusticated: false,
          rusticated_from: new Date(`${from}T00:00:00.000Z`),
          rusticated_to: new Date(`${to}T00:00:00.000Z`),
          rustication_reason: reason?.trim() || 'Temporary suspension',
        }
      : {
          is_permanently_rusticated: false,
          rusticated_from: null,
          rusticated_to: null,
          rustication_reason: null,
        };

  const updated = await prisma.student.update({
    where: { id: student.id },
    data,
    select: {
      id: true,
      full_name: true,
      admission_no: true,
      is_permanently_rusticated: true,
      rusticated_from: true,
      rusticated_to: true,
      rustication_reason: true,
    },
  });

  return NextResponse.json({ student: updated });
}
