import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  formatIsoDate,
  getTodayIstDate,
  isValidIsoDate,
  parseUtcDateOnly,
} from '@/lib/academicYear';
import { getStaffDisciplineStatus, isUserSuspendedOnDate } from '@/lib/discipline';
import {
  isActingAssignmentActiveOnDate,
  resolveEffectiveClassTeacher,
} from '@/lib/teacherAcl';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const dateParam = searchParams.get('date');
  const targetDate =
    dateParam && isValidIsoDate(dateParam)
      ? parseUtcDateOnly(dateParam)
      : getTodayIstDate();

  const [classes, teachers] = await Promise.all([
    prisma.class.findMany({
      where: { school_id: user.schoolId },
      include: {
        _count: { select: { students: { where: { is_active: true } } } },
        subjects: {
          orderBy: { name: 'asc' },
          include: {
            subject_teacher_mappings: {
              include: {
                teacher: {
                  select: { id: true, full_name: true, login_code: true, is_active: true },
                },
              },
            },
          },
        },
        class_teacher_assignments: {
          where: { is_active: true },
          include: {
            teacher: {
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
            },
          },
          orderBy: { created_at: 'desc' },
        },
      },
      orderBy: [{ name: 'asc' }, { section: 'asc' }],
    }),
    prisma.user.findMany({
      where: {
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
        class_teacher_assignments: {
          where: { is_active: true, type: 'PERMANENT' },
          include: {
            class: { select: { id: true, name: true, section: true } },
          },
        },
      },
      orderBy: { full_name: 'asc' },
    }),
  ]);

  const classRows = classes.map((cls) => {
    const permanent = cls.class_teacher_assignments.find((a) => a.type === 'PERMANENT') ?? null;
    const activeActing =
      cls.class_teacher_assignments.find((a) =>
        isActingAssignmentActiveOnDate(a, targetDate)
      ) ?? null;
    const upcomingActing =
      cls.class_teacher_assignments.find(
        (a) =>
          a.type === 'TEMPORARY_ACTING' &&
          a.from_date &&
          a.from_date.getTime() > targetDate.getTime()
      ) ?? null;

    const effective = resolveEffectiveClassTeacher(
      cls.class_teacher_assignments,
      targetDate
    );

    const permanentDiscipline = permanent
      ? getStaffDisciplineStatus(permanent.teacher, targetDate)
      : null;

    const isOrphan = effective === null;
    let orphanReason: string | null = null;
    if (isOrphan) {
      if (!permanent) orphanReason = 'UNASSIGNED';
      else if (permanent.teacher.is_permanently_dismissed)
        orphanReason = 'TEACHER_DISMISSED';
      else if (!permanent.teacher.is_active) orphanReason = 'TEACHER_INACTIVE';
      else if (isUserSuspendedOnDate(permanent.teacher, targetDate))
        orphanReason = 'TEACHER_SUSPENDED';
      else orphanReason = 'UNASSIGNED';
    }

    return {
      classId: cls.id,
      className: cls.name,
      section: cls.section,
      label: `${cls.name} - ${cls.section}`,
      studentCount: cls._count.students,
      isOrphan,
      orphanReason,
      permanentTeacher: permanent
        ? {
            assignmentId: permanent.id,
            id: permanent.teacher.id,
            fullName: permanent.teacher.full_name,
            loginCode: permanent.teacher.login_code,
            disciplineStatus: permanentDiscipline,
            suspendedFrom: formatIsoDate(permanent.teacher.suspended_from),
            suspendedTo: formatIsoDate(permanent.teacher.suspended_to),
            suspensionReason: permanent.teacher.suspension_reason,
          }
        : null,
      activeActingCover: activeActing
        ? {
            assignmentId: activeActing.id,
            id: activeActing.teacher.id,
            fullName: activeActing.teacher.full_name,
            loginCode: activeActing.teacher.login_code,
            fromDate: formatIsoDate(activeActing.from_date),
            toDate: formatIsoDate(activeActing.to_date),
          }
        : null,
      upcomingActingCover: upcomingActing
        ? {
            assignmentId: upcomingActing.id,
            id: upcomingActing.teacher.id,
            fullName: upcomingActing.teacher.full_name,
            loginCode: upcomingActing.teacher.login_code,
            fromDate: formatIsoDate(upcomingActing.from_date),
            toDate: formatIsoDate(upcomingActing.to_date),
          }
        : null,
      effectiveTeacher: effective,
      suggestedCoverDates:
        permanent && isUserSuspendedOnDate(permanent.teacher, targetDate)
          ? {
              fromDate: formatIsoDate(permanent.teacher.suspended_from),
              toDate: formatIsoDate(permanent.teacher.suspended_to),
            }
          : null,
      subjects: cls.subjects.map((sub) => ({
        id: sub.id,
        name: sub.name,
        maxMarks: sub.max_marks,
        mappings: sub.subject_teacher_mappings.map((m) => ({
          id: m.id,
          teacherId: m.teacher.id,
          teacherName: m.teacher.full_name,
          teacherLoginCode: m.teacher.login_code,
        })),
      })),
    };
  });

  const teacherOptions = teachers.map((t) => {
    const owned = t.class_teacher_assignments[0]?.class ?? null;
    return {
      id: t.id,
      fullName: t.full_name,
      loginCode: t.login_code,
      disciplineStatus: getStaffDisciplineStatus(t, targetDate),
      isActive: t.is_active && !t.is_permanently_dismissed,
      suspendedFrom: formatIsoDate(t.suspended_from),
      suspendedTo: formatIsoDate(t.suspended_to),
      permanentClass: owned
        ? { id: owned.id, name: owned.name, section: owned.section }
        : null,
    };
  });

  return NextResponse.json({
    date: formatIsoDate(targetDate),
    classes: classRows,
    teachers: teacherOptions,
    orphanCount: classRows.filter((c) => c.isOrphan).length,
  });
}
