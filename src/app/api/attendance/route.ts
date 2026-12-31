import { NextRequest, NextResponse } from 'next/server';
import { getTeacherAssignedClassIds, requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { attendanceUpsertSchema } from '@/lib/validation';
import { redis } from '@/lib/redis';
import {
  isStudentRusticatedOnDate,
  isUserSuspendedOnDate,
} from '@/lib/discipline';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
    'TEACHER',
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const classId = searchParams.get('classId');
  const dateStr = searchParams.get('date');

  if (!classId || !dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return NextResponse.json(
      { error: 'Valid classId and date (YYYY-MM-DD) are required' },
      { status: 400 }
    );
  }

  const cls = await prisma.class.findFirst({
    where: { id: classId, school_id: user.schoolId },
  });
  if (!cls) {
    return NextResponse.json({ error: 'Class not found' }, { status: 404 });
  }

  if (user.role === 'TEACHER') {
    const assigned = await getTeacherAssignedClassIds(user.schoolId, user.userId);
    if (!assigned.includes(classId)) {
      return NextResponse.json(
        { error: 'Forbidden: Class not assigned to teacher.' },
        { status: 403 }
      );
    }
  }

  const targetDate = new Date(`${dateStr}T00:00:00.000Z`);

  const [students, existing, dbUser] = await Promise.all([
    prisma.student.findMany({
      where: { school_id: user.schoolId, class_id: classId, is_active: true },
      orderBy: { roll_no: 'asc' },
      select: {
        id: true,
        roll_no: true,
        admission_no: true,
        full_name: true,
        share_token: true,
        is_permanently_rusticated: true,
        rusticated_from: true,
        rusticated_to: true,
        rustication_reason: true,
      },
    }),
    prisma.attendance.findMany({
      where: {
        school_id: user.schoolId,
        class_id: classId,
        date: targetDate,
      },
      select: { student_id: true, status: true },
    }),
    user.role === 'TEACHER'
      ? prisma.user.findUnique({
          where: { id: user.userId },
          select: {
            is_active: true,
            is_permanently_dismissed: true,
            suspended_from: true,
            suspended_to: true,
            suspension_reason: true,
          },
        })
      : Promise.resolve(null),
  ]);

  const statusMap = new Map(existing.map((e) => [e.student_id, e.status]));
  const teacherSuspended =
    dbUser !== null && isUserSuspendedOnDate(dbUser, targetDate);

  return NextResponse.json({
    class: cls,
    date: dateStr,
    isMarked: existing.length > 0,
    teacherSuspended,
    teacherSuspensionReason: teacherSuspended
      ? dbUser?.suspension_reason ?? 'Suspended by Principal'
      : null,
    students: students.map((s) => ({
      id: s.id,
      roll_no: s.roll_no,
      admission_no: s.admission_no,
      full_name: s.full_name,
      share_token: s.share_token,
      status: statusMap.get(s.id) ?? 'PRESENT',
      isRusticated: isStudentRusticatedOnDate(s, targetDate),
      isPermanentlyRusticated: s.is_permanently_rusticated,
      rusticationReason: s.rustication_reason,
    })),
  });
}

export async function POST(req: NextRequest) {
  // ADMIN_CLERK is View Only for student attendance
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'TEACHER',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const parsed = attendanceUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid attendance data' },
        { status: 400 }
      );
    }

    const { classId, date, entries } = parsed.data;
    const targetDate = new Date(`${date}T00:00:00.000Z`);

    if (user.role === 'TEACHER') {
      const dbTeacher = await prisma.user.findUnique({
        where: { id: user.userId },
        select: {
          is_active: true,
          is_permanently_dismissed: true,
          suspended_from: true,
          suspended_to: true,
          suspension_reason: true,
        },
      });
      if (dbTeacher && isUserSuspendedOnDate(dbTeacher, targetDate)) {
        return NextResponse.json(
          {
            error: `Forbidden: You are suspended for this date (${
              dbTeacher.suspension_reason ?? 'disciplinary suspension'
            }).`,
          },
          { status: 403 }
        );
      }
    }

    const cls = await prisma.class.findFirst({
      where: { id: classId, school_id: user.schoolId },
    });
    if (!cls) {
      return NextResponse.json({ error: 'Class not found' }, { status: 404 });
    }

    if (user.role === 'TEACHER') {
      const assigned = await getTeacherAssignedClassIds(user.schoolId, user.userId);
      if (!assigned.includes(classId)) {
        return NextResponse.json(
          { error: 'Forbidden: Class not assigned to teacher.' },
          { status: 403 }
        );
      }
    }

    const studentIds = entries.map((e) => e.studentId);
    const validStudents = await prisma.student.findMany({
      where: {
        id: { in: studentIds },
        school_id: user.schoolId,
        class_id: classId,
      },
      select: {
        id: true,
        full_name: true,
        share_token: true,
        is_permanently_rusticated: true,
        rusticated_from: true,
        rusticated_to: true,
        rustication_reason: true,
      },
    });

    if (validStudents.length !== studentIds.length) {
      return NextResponse.json(
        { error: 'One or more students do not belong to this school/class' },
        { status: 403 }
      );
    }

    const rusticated = validStudents.filter((s) =>
      isStudentRusticatedOnDate(s, targetDate)
    );
    if (rusticated.length > 0) {
      return NextResponse.json(
        {
          error: `Cannot mark attendance for rusticated student(s): ${rusticated
            .map((s) => s.full_name)
            .join(', ')}`,
        },
        { status: 403 }
      );
    }

    await prisma.$transaction(
      entries.map((entry) =>
        prisma.attendance.upsert({
          where: {
            school_id_student_id_date: {
              school_id: user.schoolId,
              student_id: entry.studentId,
              date: targetDate,
            },
          },
          update: {
            status: entry.status,
            marked_by: user.userId,
          },
          create: {
            school_id: user.schoolId,
            class_id: classId,
            student_id: entry.studentId,
            date: targetDate,
            status: entry.status,
            marked_by: user.userId,
          },
        })
      )
    );

    try {
      if (redis.status === 'ready') {
        const keys = validStudents
          .filter((s) => Boolean(s.share_token))
          .map((s) => `parent:${s.share_token}`);
        if (keys.length > 0) await redis.del(...keys);
      }
    } catch {
      // Non-blocking cache invalidation
    }

    return NextResponse.json({ ok: true, count: entries.length });
  } catch (err) {
    console.error('[Attendance POST] error:', err);
    return NextResponse.json(
      { error: 'Failed to save attendance' },
      { status: 500 }
    );
  }
}
