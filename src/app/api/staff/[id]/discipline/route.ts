import { NextRequest, NextResponse } from 'next/server';
import { UserRole } from '@prisma/client';
import { invalidateUserTokenVersionCache, requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { staffDisciplineSchema } from '@/lib/validation';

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
    return NextResponse.json({ error: 'Invalid staff id' }, { status: 400 });
  }

  const body = await req.json();
  const parsed = staffDisciplineSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid discipline payload' },
      { status: 400 }
    );
  }

  const target = await prisma.user.findFirst({
    where: {
      id,
      school_id: user.schoolId,
      role: { in: [UserRole.TEACHER, UserRole.ADMIN_CLERK] },
    },
    select: { id: true, full_name: true, login_code: true },
  });

  if (!target) {
    return NextResponse.json(
      { error: 'Staff member not found' },
      { status: 404 }
    );
  }

  const { mode, from, to, reason } = parsed.data;
  if (mode === 'SUSPEND' && (!from || !to)) {
    return NextResponse.json(
      { error: 'Start and end dates are required for date-range suspension.' },
      { status: 400 }
    );
  }
  if (mode === 'SUSPEND' && from && to && from > to) {
    return NextResponse.json(
      { error: 'End date must be on or after start date.' },
      { status: 400 }
    );
  }

  let data: {
    is_active: boolean;
    is_permanently_dismissed: boolean;
    suspended_from: Date | null;
    suspended_to: Date | null;
    suspension_reason: string | null;
    token_version?: { increment: number };
  };

  if (mode === 'DISMISS') {
    data = {
      is_active: false,
      is_permanently_dismissed: true,
      suspended_from: null,
      suspended_to: null,
      suspension_reason: reason?.trim() || 'Permanently dismissed by Principal',
      token_version: { increment: 1 },
    };
  } else if (mode === 'SUSPEND') {
    data = {
      is_active: true,
      is_permanently_dismissed: false,
      suspended_from: new Date(`${from}T00:00:00.000Z`),
      suspended_to: new Date(`${to}T00:00:00.000Z`),
      suspension_reason: reason?.trim() || 'Temporary suspension',
    };
  } else {
    data = {
      is_active: true,
      is_permanently_dismissed: false,
      suspended_from: null,
      suspended_to: null,
      suspension_reason: null,
    };
  }

  const updated = await prisma.user.update({
    where: { id: target.id },
    data,
    select: {
      id: true,
      login_code: true,
      full_name: true,
      is_active: true,
      is_permanently_dismissed: true,
      suspended_from: true,
      suspended_to: true,
      suspension_reason: true,
    },
  });

  // Spec rule: ownership reverts automatically when the original Class Teacher is reinstated
  if (mode === 'REINSTATE') {
    const permanentSeat = await prisma.classTeacherAssignment.findFirst({
      where: {
        school_id: user.schoolId,
        teacher_id: target.id,
        type: 'PERMANENT',
        is_active: true,
      },
      select: { class_id: true },
    });
    if (permanentSeat) {
      await prisma.classTeacherAssignment.updateMany({
        where: {
          school_id: user.schoolId,
          class_id: permanentSeat.class_id,
          type: 'TEMPORARY_ACTING',
          is_active: true,
        },
        data: { is_active: false },
      });
    }
  }

  await invalidateUserTokenVersionCache(target.id);

  return NextResponse.json({ staff: updated });
}
