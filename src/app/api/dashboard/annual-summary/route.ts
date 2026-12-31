import { NextResponse } from 'next/server';
import { UserRole } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { calculateAttendancePercentage } from '@/lib/calculations';
import { getAcademicYearDateRange, getTodayUtcDate } from '@/lib/academicYear';

const STUDENT_LOW_ATTENDANCE_THRESHOLD = 75;
const STAFF_LOW_ATTENDANCE_THRESHOLD = 85;
const STAFF_HIGH_ABSENCE_DAYS = 3;

export async function GET() {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const schoolId = user.schoolId;
  const school = await prisma.school.findUnique({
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
  });

  if (!school) {
    return NextResponse.json({ error: 'School not found' }, { status: 404 });
  }

  const { startDate, endDate } = getAcademicYearDateRange(school.academic_year);
  const todayUtc = getTodayUtcDate();

  const [
    classes,
    students,
    studentAttYtd,
    staffUsers,
    staffAttYtd,
    exams,
    notices,
  ] = await Promise.all([
    prisma.class.findMany({
      where: { school_id: schoolId },
      include: {
        _count: { select: { students: { where: { is_active: true } } } },
        class_teacher: { select: { id: true, full_name: true, login_code: true } },
      },
      orderBy: [{ name: 'asc' }, { section: 'asc' }],
    }),
    prisma.student.findMany({
      where: { school_id: schoolId, is_active: true },
      select: {
        id: true,
        full_name: true,
        admission_no: true,
        roll_no: true,
        parent_name: true,
        parent_phone: true,
        class_id: true,
        class: { select: { name: true, section: true } },
      },
    }),
    prisma.attendance.findMany({
      where: {
        school_id: schoolId,
        date: { gte: startDate, lte: endDate },
      },
      select: {
        student_id: true,
        class_id: true,
        date: true,
        status: true,
      },
    }),
    prisma.user.findMany({
      where: {
        school_id: schoolId,
        is_active: true,
        role: { in: [UserRole.TEACHER, UserRole.ADMIN_CLERK] },
      },
      select: {
        id: true,
        login_code: true,
        full_name: true,
        role: true,
        phone: true,
      },
      orderBy: [{ role: 'asc' }, { full_name: 'asc' }],
    }),
    prisma.staffAttendance.findMany({
      where: {
        school_id: schoolId,
        date: { gte: startDate, lte: endDate },
      },
      select: {
        user_id: true,
        date: true,
        status: true,
      },
    }),
    prisma.exam.findMany({
      where: { school_id: schoolId },
      select: { id: true, name: true, is_published: true },
    }),
    prisma.notice.findMany({
      where: { school_id: schoolId },
      orderBy: { published_at: 'desc' },
      take: 5,
    }),
  ]);

  const todayMs = todayUtc.getTime();

  // Student Today & YTD aggregates
  let studentPresentYtd = 0;
  let studentTodayTotal = 0;
  let studentTodayPresent = 0;
  const markedClassIdsToday = new Set<string>();
  const classYtdMap = new Map<string, { present: number; total: number }>();
  const studentYtdMap = new Map<
    string,
    { present: number; absent: number; leave: number; total: number }
  >();

  for (const row of studentAttYtd) {
    const isPresent = row.status === 'PRESENT';
    if (isPresent) studentPresentYtd++;

    if (row.date.getTime() === todayMs) {
      studentTodayTotal++;
      if (isPresent) studentTodayPresent++;
      markedClassIdsToday.add(row.class_id);
    }

    const cStat = classYtdMap.get(row.class_id) ?? { present: 0, total: 0 };
    cStat.total++;
    if (isPresent) cStat.present++;
    classYtdMap.set(row.class_id, cStat);

    const sStat = studentYtdMap.get(row.student_id) ?? {
      present: 0,
      absent: 0,
      leave: 0,
      total: 0,
    };
    sStat.total++;
    if (row.status === 'PRESENT') sStat.present++;
    else if (row.status === 'ABSENT') sStat.absent++;
    else if (row.status === 'LEAVE') sStat.leave++;
    studentYtdMap.set(row.student_id, sStat);
  }

  const classWiseSummary = classes.map((cls) => {
    const stat = classYtdMap.get(cls.id) ?? { present: 0, total: 0 };
    return {
      id: cls.id,
      name: cls.name,
      section: cls.section,
      studentCount: cls._count.students,
      classTeacherName: cls.class_teacher?.full_name ?? null,
      ytdAttendancePct: calculateAttendancePercentage(stat.present, stat.total),
      ytdTotalRecords: stat.total,
      markedToday: markedClassIdsToday.has(cls.id),
    };
  });

  const lowAttendanceStudents = students
    .map((st) => {
      const stat = studentYtdMap.get(st.id);
      if (!stat || stat.total === 0) return null;
      const pct = calculateAttendancePercentage(stat.present, stat.total);
      if (pct >= STUDENT_LOW_ATTENDANCE_THRESHOLD) return null;
      return {
        id: st.id,
        fullName: st.full_name,
        admissionNo: st.admission_no,
        rollNo: st.roll_no,
        classLabel: `${st.class.name} - ${st.class.section}`,
        parentName: st.parent_name,
        parentPhone: st.parent_phone,
        ytdAttendancePct: pct,
        presentDays: stat.present,
        absentDays: stat.absent,
        leaveDays: stat.leave,
        totalDays: stat.total,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.ytdAttendancePct - b.ytdAttendancePct);

  // Staff Today & YTD aggregates
  let staffPresentYtd = 0;
  let staffTodayPresent = 0;
  let staffTodayAbsent = 0;
  let staffTodayLeave = 0;
  const staffYtdMap = new Map<
    string,
    { present: number; absent: number; leave: number; total: number }
  >();

  for (const row of staffAttYtd) {
    if (row.status === 'PRESENT') staffPresentYtd++;

    if (row.date.getTime() === todayMs) {
      if (row.status === 'PRESENT') staffTodayPresent++;
      else if (row.status === 'ABSENT') staffTodayAbsent++;
      else if (row.status === 'LEAVE') staffTodayLeave++;
    }

    const uStat = staffYtdMap.get(row.user_id) ?? {
      present: 0,
      absent: 0,
      leave: 0,
      total: 0,
    };
    uStat.total++;
    if (row.status === 'PRESENT') uStat.present++;
    else if (row.status === 'ABSENT') uStat.absent++;
    else if (row.status === 'LEAVE') uStat.leave++;
    staffYtdMap.set(row.user_id, uStat);
  }

  const highAbsenceTeachers = staffUsers
    .filter((s) => s.role === UserRole.TEACHER)
    .map((t) => {
      const stat = staffYtdMap.get(t.id);
      if (!stat || stat.total === 0) return null;
      const pct = calculateAttendancePercentage(stat.present, stat.total);
      if (
        pct >= STAFF_LOW_ATTENDANCE_THRESHOLD &&
        stat.absent + stat.leave < STAFF_HIGH_ABSENCE_DAYS
      ) {
        return null;
      }
      return {
        id: t.id,
        loginCode: t.login_code,
        fullName: t.full_name,
        phone: t.phone,
        ytdAttendancePct: pct,
        absentDays: stat.absent,
        leaveDays: stat.leave,
        totalDays: stat.total,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.ytdAttendancePct - b.ytdAttendancePct);

  const publishedExamsCount = exams.filter((e) => e.is_published).length;
  const draftExamsCount = exams.length - publishedExamsCount;
  const staffTodayTotal = staffTodayPresent + staffTodayAbsent + staffTodayLeave;

  return NextResponse.json({
    school,
    academicYearRange: {
      start: startDate.toISOString().slice(0, 10),
      end: endDate.toISOString().slice(0, 10),
    },
    stats: {
      totalStudents: students.length,
      totalStaff: staffUsers.length,
      totalClasses: classes.length,
      unmarkedClassesTodayCount: classWiseSummary.filter((c) => !c.markedToday)
        .length,
      publishedExamsCount,
      draftExamsCount,
      studentAttendance: {
        todayPct: calculateAttendancePercentage(
          studentTodayPresent,
          studentTodayTotal
        ),
        todayPresentCount: studentTodayPresent,
        todayMarkedCount: studentTodayTotal,
        ytdPct: calculateAttendancePercentage(
          studentPresentYtd,
          studentAttYtd.length
        ),
        ytdTotalRecords: studentAttYtd.length,
      },
      staffAttendance: {
        todayPct: calculateAttendancePercentage(
          staffTodayPresent,
          staffTodayTotal
        ),
        todayPresent: staffTodayPresent,
        todayAbsent: staffTodayAbsent,
        todayLeave: staffTodayLeave,
        todayMarkedCount: staffTodayTotal,
        ytdPct: calculateAttendancePercentage(
          staffPresentYtd,
          staffAttYtd.length
        ),
        ytdTotalRecords: staffAttYtd.length,
      },
    },
    classWiseSummary,
    alerts: {
      lowAttendanceStudents,
      highAbsenceTeachers,
    },
    notices,
  });
}
