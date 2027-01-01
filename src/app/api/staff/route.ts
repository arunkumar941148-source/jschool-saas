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
import { calculateAttendancePercentage } from '@/lib/calculations';
import { getAcademicYearDateRange, getTodayUtcDate } from '@/lib/academicYear';
import { getStaffDisciplineStatus } from '@/lib/discipline';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rateLimit';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q')?.trim().toLowerCase() ?? '';
  const roleFilter = searchParams.get('role')?.trim().toUpperCase() ?? '';
  const statusFilter = searchParams.get('status')?.trim().toUpperCase() ?? '';

  const school = await prisma.school.findUnique({
    where: { id: user.schoolId },
    select: { academic_year: true },
  });
  const { startDate, endDate } = getAcademicYearDateRange(
    school?.academic_year ?? '2026-27'
  );
  const todayUtc = getTodayUtcDate();

  const [staff, attendanceRows] = await Promise.all([
    prisma.user.findMany({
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
        is_permanently_dismissed: true,
        suspended_from: true,
        suspended_to: true,
        suspension_reason: true,
        created_at: true,
        homeroom_classes: {
          select: { id: true, name: true, section: true },
          orderBy: [{ name: 'asc' }, { section: 'asc' }],
        },
      },
      orderBy: [{ role: 'asc' }, { login_code: 'asc' }],
    }),
    prisma.staffAttendance.findMany({
      where: {
        school_id: user.schoolId,
        date: { gte: startDate, lte: endDate },
      },
      select: { user_id: true, date: true, status: true },
    }),
  ]);

  const attMap = new Map<
    string,
    {
      present: number;
      absent: number;
      leave: number;
      total: number;
      todayStatus: string | null;
    }
  >();
  for (const row of attendanceRows) {
    const stat = attMap.get(row.user_id) ?? {
      present: 0,
      absent: 0,
      leave: 0,
      total: 0,
      todayStatus: null,
    };
    stat.total++;
    if (row.status === 'PRESENT') stat.present++;
    else if (row.status === 'ABSENT') stat.absent++;
    else if (row.status === 'LEAVE') stat.leave++;
    if (row.date.getTime() === todayUtc.getTime()) {
      stat.todayStatus = row.status;
    }
    attMap.set(row.user_id, stat);
  }

  let mapped = staff.map((s) => {
    const stat = attMap.get(s.id) ?? {
      present: 0,
      absent: 0,
      leave: 0,
      total: 0,
      todayStatus: null,
    };
    return {
      ...s,
      discipline_status: getStaffDisciplineStatus(s, todayUtc),
      today_status: stat.todayStatus,
      assigned_classes: s.homeroom_classes.map(
        (c) => `${c.name} - ${c.section}`
      ),
      attendance: {
        ytdPct: calculateAttendancePercentage(stat.present, stat.total),
        presentDays: stat.present,
        absentDays: stat.absent,
        leaveDays: stat.leave,
        totalDays: stat.total,
      },
    };
  });

  if (roleFilter === 'TEACHER' || roleFilter === 'ADMIN_CLERK') {
    mapped = mapped.filter((s) => s.role === roleFilter);
  }
  if (statusFilter === 'SUSPENDED_OR_DISMISSED') {
    mapped = mapped.filter(
      (s) =>
        s.discipline_status === 'SUSPENDED' ||
        s.discipline_status === 'DISMISSED'
    );
  } else if (
    statusFilter === 'ACTIVE' ||
    statusFilter === 'SUSPENDED' ||
    statusFilter === 'DISMISSED' ||
    statusFilter === 'INACTIVE'
  ) {
    mapped = mapped.filter((s) => s.discipline_status === statusFilter);
  }
  if (q) {
    mapped = mapped.filter((s) => {
      const classesText = s.assigned_classes.join(' ').toLowerCase();
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.login_code.toLowerCase().includes(q) ||
        (s.phone ?? '').toLowerCase().includes(q) ||
        classesText.includes(q)
      );
    });
  }

  return NextResponse.json({ staff: mapped });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const limit = await checkRateLimit(
    `staff-create:${user.schoolId}:${user.userId}`,
    20,
    60
  );
  if (!limit.allowed) {
    return rateLimitExceededResponse(
      limit.retryAfterSeconds,
      'Too many staff creation requests. Please wait before trying again.'
    );
  }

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
