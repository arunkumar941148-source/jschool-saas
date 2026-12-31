import { NextRequest, NextResponse } from 'next/server';
import { UserRole } from '@prisma/client';
import {
  hashPassword,
  invalidateUserTokenVersionCache,
  requireAuth,
} from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { allocateNextLoginCode } from '@/lib/codes';
import { createStaffSchema, updateStaffSchema } from '@/lib/validation';

export async function GET() {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const staff = await prisma.user.findMany({
    where: {
      school_id: user.schoolId,
      role: {
        in: [UserRole.SCHOOL_OWNER, UserRole.ADMIN_CLERK, UserRole.TEACHER],
      },
    },
    select: {
      id: true,
      login_code: true,
      full_name: true,
      email: true,
      phone: true,
      role: true,
      is_active: true,
      created_at: true,
    },
    orderBy: [{ role: 'asc' }, { login_code: 'asc' }],
  });

  return NextResponse.json({ staff });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const body = await req.json();
  const parsed = createStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid staff payload' },
      { status: 400 }
    );
  }

  const school = await prisma.school.findUnique({
    where: { id: user.schoolId },
    select: { id: true, code: true },
  });
  if (!school) {
    return NextResponse.json({ error: 'School not found' }, { status: 404 });
  }

  const passwordHash = await hashPassword(parsed.data.password);

  const created = await prisma.$transaction(async (tx) => {
    const loginCode = await allocateNextLoginCode(
      tx,
      user.schoolId,
      school.code,
      parsed.data.role
    );
    return tx.user.create({
      data: {
        school_id: user.schoolId,
        login_code: loginCode,
        full_name: parsed.data.fullName,
        email: parsed.data.email ?? null,
        phone: parsed.data.phone ?? null,
        password_hash: passwordHash,
        role: parsed.data.role,
      },
      select: {
        id: true,
        login_code: true,
        full_name: true,
        email: true,
        phone: true,
        role: true,
        is_active: true,
        created_at: true,
      },
    });
  });

  return NextResponse.json({ staff: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const body = await req.json();
  const parsed = updateStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid update payload' },
      { status: 400 }
    );
  }

  const existing = await prisma.user.findFirst({
    where: {
      id: parsed.data.userId,
      school_id: user.schoolId,
      role: { in: [UserRole.ADMIN_CLERK, UserRole.TEACHER] },
    },
    select: { id: true },
  });

  if (!existing) {
    return NextResponse.json(
      { error: 'Staff member not found' },
      { status: 404 }
    );
  }

  const shouldBumpTokenVersion =
    parsed.data.isActive === false || parsed.data.role !== undefined;

  const updated = await prisma.user.update({
    where: { id: existing.id },
    data: {
      ...(parsed.data.fullName !== undefined
        ? { full_name: parsed.data.fullName }
        : {}),
      ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
      ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
      ...(parsed.data.isActive !== undefined
        ? { is_active: parsed.data.isActive }
        : {}),
      ...(shouldBumpTokenVersion ? { token_version: { increment: 1 } } : {}),
    },
    select: {
      id: true,
      login_code: true,
      full_name: true,
      email: true,
      phone: true,
      role: true,
      is_active: true,
    },
  });

  if (shouldBumpTokenVersion) {
    await invalidateUserTokenVersionCache(existing.id);
  }

  return NextResponse.json({ staff: updated });
}
