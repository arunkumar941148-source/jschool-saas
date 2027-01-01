import { NextResponse } from 'next/server';
import { UserRole } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { calculateAttendancePercentage } from '@/lib/calculations';
import { getTodayUtcDate } from '@/lib/academicYear';

export async function GET() {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const schoolId = user.schoolId;
  const todayUtc = getTodayUtcDate();

  const [
    school,
    totalStudents,
    totalTeachers,
    totalOtherStaff,
    classes,
    todayStudentAtt,
    todayStaffAtt,
    draftExams,
    publishedExamsCount,
    recentNotices,
  ] = await Promise.all([
    prisma.school.findUnique({
      where: { id: schoolId },
      select: {
        id: true,
        name: true,
        code: true,
        academic_year: true,
        enable_fee_alerts: true,
        enable_online_fees: true,
        enable_ticketing: true,
      },
    }),
    prisma.student.count({
      where: { school_id: schoolId, is_active: true },
    }),
    prisma.user.count({
      where: {
        school_id: schoolId,
        is_active: true,
        is_permanently_dismissed: false,
        role: UserRole.TEACHER,
      },
    }),
    prisma.user.count({
      where: {
        school_id: schoolId,
        is_active: true,
        is_permanently_dismissed: false,
        role: UserRole.ADMIN_CLERK,
      },
    }),
    prisma.class.findMany({
      where: { school_id: schoolId },
      include: {
        _count: { select: { students: { where: { is_active: true } } } },
        class_teacher: { select: { full_name: true } },
      },
      orderBy: [{ name: 'asc' }, { section: 'asc' }],
    }),
    prisma.attendance.findMany({
      where: { school_id: schoolId, date: todayUtc },
      select: { class_id: true, status: true },
    }),
    prisma.staffAttendance.findMany({
      where: { school_id: schoolId, date: todayUtc },
      select: {
        status: true,
        user: { select: { role: true } },
      },
    }),
    prisma.exam.findMany({
      where: { school_id: schoolId, is_published: false },
      orderBy: { created_at: 'desc' },
      select: { id: true, name: true, academic_year: true, is_published: true },
    }),
    prisma.exam.count({
      where: { school_id: schoolId, is_published: true },
    }),
    prisma.notice.findMany({
      where: { school_id: schoolId },
      orderBy: { published_at: 'desc' },
      take: 5,
      select: {
        id: true,
        title: true,
        body: true,
        priority: true,
        audience: true,
        target_class_id: true,
        target_student_id: true,
        target_user_id: true,
        published_at: true,
        updated_at: true,
      },
    }),
  ]);

  if (!school) {
    return NextResponse.json({ error: 'School not found' }, { status: 404 });
  }

  const markedClassIds = new Set(todayStudentAtt.map((a) => a.class_id));
  const unmarkedClasses = classes
    .filter((c) => !markedClassIds.has(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      section: c.section,
      studentCount: c._count.students,
      classTeacherName: c.class_teacher?.full_name ?? null,
    }));

  const studentPresentToday = todayStudentAtt.filter(
    (a) => a.status === 'PRESENT'
  ).length;
  const studentAbsentToday = todayStudentAtt.filter(
    (a) => a.status === 'ABSENT'
  ).length;
  const studentLeaveToday = todayStudentAtt.filter(
    (a) => a.status === 'LEAVE'
  ).length;

  const teacherAttToday = todayStaffAtt.filter(
    (a) => a.user.role === UserRole.TEACHER
  );
  const teacherPresentToday = teacherAttToday.filter(
    (a) => a.status === 'PRESENT'
  ).length;
  const teacherAbsentToday = teacherAttToday.filter(
    (a) => a.status === 'ABSENT'
  ).length;
  const teacherLeaveToday = teacherAttToday.filter(
    (a) => a.status === 'LEAVE'
  ).length;

  return NextResponse.json({
    school,
    date: todayUtc.toISOString().slice(0, 10),
    counts: {
      totalStudents,
      totalTeachers,
      totalOtherStaff,
      totalClasses: classes.length,
    },
    today: {
      studentAttendance: {
        percentage: calculateAttendancePercentage(
          studentPresentToday,
          todayStudentAtt.length
        ),
        present: studentPresentToday,
        absent: studentAbsentToday,
        leave: studentLeaveToday,
        markedCount: todayStudentAtt.length,
        unmarkedClassesCount: unmarkedClasses.length,
      },
      teacherAttendance: {
        percentage: calculateAttendancePercentage(
          teacherPresentToday,
          teacherAttToday.length
        ),
        present: teacherPresentToday,
        absent: teacherAbsentToday,
        leave: teacherLeaveToday,
        markedCount: teacherAttToday.length,
      },
    },
    unmarkedClasses,
    pendingExams: draftExams,
    publishedExamsCount,
    notices: recentNotices,
  });
}
