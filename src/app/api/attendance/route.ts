import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { attendanceUpsertSchema } from '@/lib/validation';
import { redis } from '@/lib/redis';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth();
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

  const targetDate = new Date(`${dateStr}T00:00:00.000Z`);

  const [students, existing] = await Promise.all([
    prisma.student.findMany({
      where: { school_id: user.schoolId, class_id: classId, is_active: true },
      orderBy: { roll_no: 'asc' },
      select: {
        id: true,
        roll_no: true,
        admission_no: true,
        full_name: true,
        share_token: true,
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
  ]);

  const statusMap = new Map(existing.map((e) => [e.student_id, e.status]));

  return NextResponse.json({
    class: cls,
    date: dateStr,
    isMarked: existing.length > 0,
    students: students.map((s) => ({
      ...s,
      status: statusMap.get(s.id) ?? 'PRESENT',
    })),
  });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
    'TEACHER',
    'SUPER_ADMIN',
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
    const cls = await prisma.class.findFirst({
      where: { id: classId, school_id: user.schoolId },
    });
    if (!cls) {
      return NextResponse.json({ error: 'Class not found' }, { status: 404 });
    }

    // Verify all students belong to this school and class
    const studentIds = entries.map((e) => e.studentId);
    const validStudents = await prisma.student.findMany({
      where: {
        id: { in: studentIds },
        school_id: user.schoolId,
        class_id: classId,
      },
      select: { id: true, share_token: true },
    });

    if (validStudents.length !== studentIds.length) {
      return NextResponse.json(
        { error: 'One or more students do not belong to this school/class' },
        { status: 403 }
      );
    }

    const targetDate = new Date(`${date}T00:00:00.000Z`);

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

    // Invalidate parent dashboard cache for affected students
    try {
      if (redis.status === 'ready') {
        const keys = validStudents.map((s) => `parent:${s.share_token}`);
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
