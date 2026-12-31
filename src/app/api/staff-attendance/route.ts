import { NextRequest, NextResponse } from 'next/server';
import { UserRole } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { isValidIsoDate } from '@/lib/academicYear';
import { staffAttendanceUpsertSchema } from '@/lib/validation';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const dateStr =
    searchParams.get('date') || new Date().toISOString().slice(0, 10);

  if (!isValidIsoDate(dateStr)) {
    return NextResponse.json(
      { error: 'Valid date (YYYY-MM-DD) is required' },
      { status: 400 }
    );
  }

  const targetDate = new Date(`${dateStr}T00:00:00.000Z`);

  const [staff, existing] = await Promise.all([
    prisma.user.findMany({
      where: {
        school_id: user.schoolId,
        is_active: true,
        role: { in: [UserRole.TEACHER, UserRole.ADMIN_CLERK] },
      },
      select: {
        id: true,
        login_code: true,
        full_name: true,
        role: true,
        phone: true,
        homeroom_classes: {
          select: { name: true, section: true },
        },
      },
      orderBy: [{ role: 'asc' }, { full_name: 'asc' }],
    }),
    prisma.staffAttendance.findMany({
      where: {
        school_id: user.schoolId,
        date: targetDate,
      },
      select: { user_id: true, status: true },
    }),
  ]);

  const statusMap = new Map(existing.map((e) => [e.user_id, e.status]));

  return NextResponse.json({
    date: dateStr,
    isMarked: existing.length > 0,
    staff: staff.map((s) => ({
      id: s.id,
      loginCode: s.login_code,
      fullName: s.full_name,
      role: s.role,
      phone: s.phone,
      assignedClasses: s.homeroom_classes.map((c) => `${c.name} - ${c.section}`),
      status: statusMap.get(s.id) ?? 'PRESENT',
    })),
  });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'ADMIN_CLERK',
    'SCHOOL_OWNER',
    'SUPER_ADMIN',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const parsed = staffAttendanceUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid staff attendance data',
        },
        { status: 400 }
      );
    }

    const { date, entries } = parsed.data;
    const userIds = Array.from(new Set(entries.map((e) => e.userId)));

    const validStaff = await prisma.user.findMany({
      where: {
        id: { in: userIds },
        school_id: user.schoolId,
        role: { in: [UserRole.TEACHER, UserRole.ADMIN_CLERK] },
      },
      select: { id: true },
    });

    if (validStaff.length !== userIds.length) {
      return NextResponse.json(
        { error: 'One or more staff users do not belong to this school' },
        { status: 403 }
      );
    }

    const targetDate = new Date(`${date}T00:00:00.000Z`);

    await prisma.$transaction(
      entries.map((entry) =>
        prisma.staffAttendance.upsert({
          where: {
            school_id_user_id_date: {
              school_id: user.schoolId,
              user_id: entry.userId,
              date: targetDate,
            },
          },
          update: {
            status: entry.status,
            marked_by: user.userId,
          },
          create: {
            school_id: user.schoolId,
            user_id: entry.userId,
            date: targetDate,
            status: entry.status,
            marked_by: user.userId,
          },
        })
      )
    );

    return NextResponse.json({ ok: true, count: entries.length });
  } catch (err) {
    console.error('[Staff Attendance POST] error:', err);
    return NextResponse.json(
      { error: 'Failed to save staff attendance' },
      { status: 500 }
    );
  }
}
