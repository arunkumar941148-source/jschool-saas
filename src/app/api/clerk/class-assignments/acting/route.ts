import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { actingClassAssignmentSchema } from '@/lib/validation';
import { formatIsoDate, parseUtcDateOnly } from '@/lib/academicYear';
import { isUserSuspendedOnDate } from '@/lib/discipline';

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const parsed = actingClassAssignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid acting cover payload' },
        { status: 400 }
      );
    }

    const { classId, teacherId, fromDate, toDate, replaceExisting } = parsed.data;
    const from = parseUtcDateOnly(fromDate);
    const to = parseUtcDateOnly(toDate);

    const [cls, teacher] = await Promise.all([
      prisma.class.findFirst({
        where: { id: classId, school_id: user.schoolId },
        select: { id: true, name: true, section: true },
      }),
      prisma.user.findFirst({
        where: {
          id: teacherId,
          school_id: user.schoolId,
          role: 'TEACHER',
        },
        select: {
          id: true,
          full_name: true,
          login_code: true,
          is_active: true,
          is_permanently_dismissed: true,
          suspended_from: true,
          suspended_to: true,
          suspension_reason: true,
        },
      }),
    ]);

    if (!cls) {
      return NextResponse.json({ error: 'Class not found' }, { status: 404 });
    }
    if (!teacher) {
      return NextResponse.json({ error: 'Teacher not found' }, { status: 404 });
    }
    if (!teacher.is_active || teacher.is_permanently_dismissed) {
      return NextResponse.json(
        { error: 'Cannot assign an inactive or dismissed teacher as Acting Class Teacher.' },
        { status: 400 }
      );
    }
    if (
      isUserSuspendedOnDate(teacher, from) ||
      isUserSuspendedOnDate(teacher, to)
    ) {
      return NextResponse.json(
        { error: 'Selected teacher is suspended during the requested cover dates.' },
        { status: 400 }
      );
    }

    // Check overlapping active TEMPORARY_ACTING cover for the same class
    const overlapping = await prisma.classTeacherAssignment.findMany({
      where: {
        school_id: user.schoolId,
        class_id: classId,
        type: 'TEMPORARY_ACTING',
        is_active: true,
        from_date: { lte: to },
        to_date: { gte: from },
      },
      include: {
        teacher: { select: { full_name: true, login_code: true } },
      },
    });

    if (overlapping.length > 0 && !replaceExisting) {
      const existing = overlapping[0];
      return NextResponse.json(
        {
          code: 'ACTING_COVER_OVERLAP',
          error: `${existing.teacher.full_name} (${existing.teacher.login_code}) already covers ${cls.name} - ${cls.section} from ${formatIsoDate(existing.from_date)} to ${formatIsoDate(existing.to_date)}. Confirm to replace existing cover.`,
        },
        { status: 409 }
      );
    }

    const assignment = await prisma.$transaction(async (tx) => {
      if (overlapping.length > 0) {
        await tx.classTeacherAssignment.updateMany({
          where: { id: { in: overlapping.map((o) => o.id) } },
          data: { is_active: false },
        });
      }

      return tx.classTeacherAssignment.create({
        data: {
          school_id: user.schoolId,
          class_id: classId,
          teacher_id: teacherId,
          type: 'TEMPORARY_ACTING',
          from_date: from,
          to_date: to,
          is_active: true,
          assigned_by: user.userId,
        },
      });
    });

    return NextResponse.json({
      ok: true,
      assignment: {
        ...assignment,
        from_date: formatIsoDate(assignment.from_date),
        to_date: formatIsoDate(assignment.to_date),
      },
    });
  } catch (err) {
    console.error('[Acting Assignment POST] error:', err);
    return NextResponse.json(
      { error: 'Failed to assign acting Class Teacher' },
      { status: 500 }
    );
  }
}
