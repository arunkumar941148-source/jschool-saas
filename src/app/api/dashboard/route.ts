import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { calculateAttendancePercentage } from '@/lib/calculations';

export async function GET() {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  const schoolId = user.schoolId;
  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );

  const [
    school,
    totalStudents,
    classes,
    todayAttendance,
    publishedExamsCount,
    notices,
  ] = await Promise.all([
    prisma.school.findUnique({
      where: { id: schoolId },
      select: {
        id: true,
        name: true,
        code: true,
        address: true,
        academic_year: true,
        enable_fee_alerts: true,
        enable_online_fees: true,
        enable_ticketing: true,
      },
    }),
    prisma.student.count({
      where: { school_id: schoolId, is_active: true },
    }),
    prisma.class.findMany({
      where: { school_id: schoolId },
      include: {
        _count: { select: { students: true } },
      },
      orderBy: [{ name: 'asc' }, { section: 'asc' }],
    }),
    prisma.attendance.findMany({
      where: { school_id: schoolId, date: todayUtc },
      select: { class_id: true, status: true },
    }),
    prisma.exam.count({
      where: { school_id: schoolId, is_published: true },
    }),
    prisma.notice.findMany({
      where:
        user.role === 'ADMIN_CLERK'
          ? {
              school_id: schoolId,
              OR: [
                { audience: 'ALL_SCHOOL' },
                { audience: 'STAFF_ONLY' },
                { audience: 'SPECIFIC_CLASS' },
                { target_user_id: user.userId },
              ],
            }
          : { school_id: schoolId },
      orderBy: { published_at: 'desc' },
      take: 5,
    }),
  ]);

  const markedClassIds = new Set(todayAttendance.map((a) => a.class_id));
  const unmarkedClasses = classes
    .filter((c) => !markedClassIds.has(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      section: c.section,
      studentCount: c._count.students,
    }));

  const presentToday = todayAttendance.filter(
    (a) => a.status === 'PRESENT'
  ).length;
  const todayAttendancePct = calculateAttendancePercentage(
    presentToday,
    todayAttendance.length
  );

  return NextResponse.json({
    school,
    stats: {
      totalStudents,
      totalClasses: classes.length,
      todayMarkedCount: todayAttendance.length,
      todayPresentCount: presentToday,
      todayAttendancePct,
      publishedExamsCount,
    },
    unmarkedClasses,
    notices,
  });
}
