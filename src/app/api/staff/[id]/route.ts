import { NextRequest, NextResponse } from 'next/server';
import { UserRole } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { calculateAttendancePercentage } from '@/lib/calculations';
import { getAcademicYearDateRange, getTodayUtcDate } from '@/lib/academicYear';
import { getStaffDisciplineStatus } from '@/lib/discipline';

export async function GET(
  _req: NextRequest,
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

  const school = await prisma.school.findUnique({
    where: { id: user.schoolId },
    select: { academic_year: true },
  });
  const { startDate, endDate } = getAcademicYearDateRange(
    school?.academic_year ?? '2026-27'
  );
  const todayUtc = getTodayUtcDate();

  const staff = await prisma.user.findFirst({
    where: {
      id,
      school_id: user.schoolId,
      role: { in: [UserRole.TEACHER, UserRole.ADMIN_CLERK] },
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
      praises_received: {
        orderBy: { created_at: 'desc' },
        select: {
          id: true,
          visibility: true,
          title: true,
          message: true,
          revoked_at: true,
          clap_count: true,
          created_at: true,
          author: { select: { full_name: true, login_code: true } },
        },
      },
    },
  });

  if (!staff) {
    return NextResponse.json(
      { error: 'Staff member not found' },
      { status: 404 }
    );
  }

  const attRows = await prisma.staffAttendance.findMany({
    where: {
      school_id: user.schoolId,
      user_id: staff.id,
      date: { gte: startDate, lte: endDate },
    },
    select: { date: true, status: true },
  });

  const todayRow = attRows.find(
    (r) => r.date.getTime() === todayUtc.getTime()
  );
  const presentDays = attRows.filter((r) => r.status === 'PRESENT').length;
  const absentDays = attRows.filter((r) => r.status === 'ABSENT').length;
  const leaveDays = attRows.filter((r) => r.status === 'LEAVE').length;
  const totalDays = attRows.length;

  return NextResponse.json({
    staff: {
      id: staff.id,
      loginCode: staff.login_code,
      fullName: staff.full_name,
      email: staff.email,
      phone: staff.phone,
      role: staff.role,
      isActive: staff.is_active,
      assignedClasses: staff.homeroom_classes.map(
        (c) => `${c.name} - ${c.section}`
      ),
      discipline: {
        status: getStaffDisciplineStatus(staff, todayUtc),
        isPermanentlyDismissed: staff.is_permanently_dismissed,
        suspendedFrom: staff.suspended_from,
        suspendedTo: staff.suspended_to,
        reason: staff.suspension_reason,
      },
      todayStatus: todayRow?.status ?? null,
      attendanceYtd: {
        academicYear: school?.academic_year ?? '2026-27',
        percentage: calculateAttendancePercentage(presentDays, totalDays),
        presentDays,
        absentDays,
        leaveDays,
        totalDays,
      },
      praises: staff.praises_received.map((p) => ({
        id: p.id,
        visibility: p.visibility,
        title: p.title,
        message: p.message,
        revokedAt: p.revoked_at,
        clapCount: p.clap_count,
        createdAt: p.created_at,
        givenByName: p.author.full_name,
      })),
    },
  });
}
