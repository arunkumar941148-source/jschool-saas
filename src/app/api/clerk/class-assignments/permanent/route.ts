import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { permanentClassAssignmentSchema } from '@/lib/validation';

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const parsed = permanentClassAssignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid assignment payload' },
        { status: 400 }
      );
    }

    const { classId, teacherId, forceReassign } = parsed.data;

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
        { error: 'Cannot assign an inactive or dismissed teacher as Class Teacher.' },
        { status: 400 }
      );
    }

    // Check 1-Class-Teacher-per-teacher rule
    const existingTeacherSeat = await prisma.classTeacherAssignment.findFirst({
      where: {
        school_id: user.schoolId,
        teacher_id: teacherId,
        type: 'PERMANENT',
        is_active: true,
        class_id: { not: classId },
      },
      include: {
        class: { select: { id: true, name: true, section: true } },
      },
    });

    if (existingTeacherSeat && !forceReassign) {
      return NextResponse.json(
        {
          code: 'TEACHER_ALREADY_OWNS_CLASS',
          error: `${teacher.full_name} (${teacher.login_code}) is already permanent Class Teacher of ${existingTeacherSeat.class.name} - ${existingTeacherSeat.class.section}. Confirm reassignment to move them to ${cls.name} - ${cls.section}.`,
          currentClass: {
            id: existingTeacherSeat.class.id,
            name: existingTeacherSeat.class.name,
            section: existingTeacherSeat.class.section,
          },
        },
        { status: 409 }
      );
    }

    const assignment = await prisma.$transaction(async (tx) => {
      if (existingTeacherSeat) {
        await tx.classTeacherAssignment.update({
          where: { id: existingTeacherSeat.id },
          data: { is_active: false },
        });
        await tx.class.update({
          where: { id: existingTeacherSeat.class_id },
          data: { class_teacher_id: null },
        });
      }

      // Deactivate previous permanent Class Teacher on target class
      await tx.classTeacherAssignment.updateMany({
        where: {
          school_id: user.schoolId,
          class_id: classId,
          type: 'PERMANENT',
          is_active: true,
        },
        data: { is_active: false },
      });

      // Keep legacy column synced for backward compatibility
      await tx.class.update({
        where: { id: classId },
        data: { class_teacher_id: teacherId },
      });

      return tx.classTeacherAssignment.create({
        data: {
          school_id: user.schoolId,
          class_id: classId,
          teacher_id: teacherId,
          type: 'PERMANENT',
          is_active: true,
          assigned_by: user.userId,
        },
      });
    });

    return NextResponse.json({
      ok: true,
      assignment,
      reassignedFrom: existingTeacherSeat
        ? {
            id: existingTeacherSeat.class.id,
            name: existingTeacherSeat.class.name,
            section: existingTeacherSeat.class.section,
          }
        : null,
    });
  } catch (err) {
    console.error('[Permanent Assignment POST] error:', err);
    return NextResponse.json(
      { error: 'Failed to assign permanent Class Teacher' },
      { status: 500 }
    );
  }
}
