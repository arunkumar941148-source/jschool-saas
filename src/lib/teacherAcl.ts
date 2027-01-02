import type { ClassTeacherAssignmentType, UserRole } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { isDateInRange, isUserSuspendedOnDate } from '@/lib/discipline';
import { formatIsoDate, getTodayIstDate } from '@/lib/academicYear';

export interface AclUser {
  userId: string;
  schoolId: string;
  role: UserRole;
}

export interface AssignmentTeacherSnapshot {
  id: string;
  full_name: string;
  login_code: string;
  is_active: boolean;
  is_permanently_dismissed: boolean;
  suspended_from: Date | null;
  suspended_to: Date | null;
  suspension_reason: string | null;
}

export interface ClassTeacherAssignmentRecord {
  id: string;
  school_id: string;
  class_id: string;
  teacher_id: string;
  type: ClassTeacherAssignmentType;
  from_date: Date | null;
  to_date: Date | null;
  is_active: boolean;
  teacher: AssignmentTeacherSnapshot;
}

export interface EffectiveClassTeacher {
  assignmentId: string;
  teacherId: string;
  teacherName: string;
  teacherLoginCode: string;
  type: ClassTeacherAssignmentType;
  isActing: boolean;
  fromDate: string | null;
  toDate: string | null;
}

export interface ActiveHomeroomInfo {
  classId: string;
  className: string;
  section: string;
  assignmentId: string;
  isActing: boolean;
  actingFrom: string | null;
  actingUntil: string | null;
}

export interface OrphanClassInfo {
  classId: string;
  className: string;
  section: string;
  reason: 'UNASSIGNED' | 'TEACHER_SUSPENDED' | 'TEACHER_DISMISSED' | 'TEACHER_INACTIVE';
  permanentTeacher: {
    id: string;
    fullName: string;
    loginCode: string;
    suspendedFrom: string | null;
    suspendedTo: string | null;
    suspensionReason: string | null;
  } | null;
}

export function isTeacherEligibleOnDate(
  teacher: Pick<
    AssignmentTeacherSnapshot,
    'is_active' | 'is_permanently_dismissed' | 'suspended_from' | 'suspended_to' | 'suspension_reason'
  >,
  targetDate: Date
): boolean {
  if (!teacher.is_active || teacher.is_permanently_dismissed) return false;
  if (isUserSuspendedOnDate(teacher, targetDate)) return false;
  return true;
}

export function isActingAssignmentActiveOnDate(
  assignment: Pick<ClassTeacherAssignmentRecord, 'type' | 'is_active' | 'from_date' | 'to_date'>,
  targetDate: Date
): boolean {
  if (!assignment.is_active || assignment.type !== 'TEMPORARY_ACTING') return false;
  if (!assignment.from_date || !assignment.to_date) return false;
  return isDateInRange(targetDate, assignment.from_date, assignment.to_date);
}

/**
 * Pure resolver: given all active assignments for one class, returns the single
 * effective Class Teacher for `targetDate` (acting substitute takes precedence
 * over permanent; ineligible/suspended/dismissed teachers return null).
 */
export function resolveEffectiveClassTeacher(
  assignments: ClassTeacherAssignmentRecord[],
  targetDate: Date
): EffectiveClassTeacher | null {
  const activeActing = assignments.find(
    (a) => isActingAssignmentActiveOnDate(a, targetDate) && isTeacherEligibleOnDate(a.teacher, targetDate)
  );
  if (activeActing) {
    return {
      assignmentId: activeActing.id,
      teacherId: activeActing.teacher_id,
      teacherName: activeActing.teacher.full_name,
      teacherLoginCode: activeActing.teacher.login_code,
      type: 'TEMPORARY_ACTING',
      isActing: true,
      fromDate: formatIsoDate(activeActing.from_date),
      toDate: formatIsoDate(activeActing.to_date),
    };
  }

  const activePermanent = assignments.find(
    (a) => a.is_active && a.type === 'PERMANENT' && isTeacherEligibleOnDate(a.teacher, targetDate)
  );
  if (activePermanent) {
    return {
      assignmentId: activePermanent.id,
      teacherId: activePermanent.teacher_id,
      teacherName: activePermanent.teacher.full_name,
      teacherLoginCode: activePermanent.teacher.login_code,
      type: 'PERMANENT',
      isActing: false,
      fromDate: null,
      toDate: null,
    };
  }

  return null;
}

const TEACHER_SELECT = {
  id: true,
  full_name: true,
  login_code: true,
  is_active: true,
  is_permanently_dismissed: true,
  suspended_from: true,
  suspended_to: true,
  suspension_reason: true,
} as const;

export async function getActiveClassTeacherForClass(
  schoolId: string,
  classId: string,
  targetDate: Date = getTodayIstDate()
): Promise<EffectiveClassTeacher | null> {
  const assignments = await prisma.classTeacherAssignment.findMany({
    where: {
      school_id: schoolId,
      class_id: classId,
      is_active: true,
    },
    include: {
      teacher: { select: TEACHER_SELECT },
    },
    orderBy: [{ type: 'desc' }, { updated_at: 'desc' }],
  });

  return resolveEffectiveClassTeacher(assignments, targetDate);
}

/**
 * Returns the homeroom class(es) where `teacherId` is currently the effective
 * Class Teacher (permanent or acting) on `targetDate`.
 */
export async function getTeacherActiveHomeroom(
  schoolId: string,
  teacherId: string,
  targetDate: Date = getTodayIstDate()
): Promise<ActiveHomeroomInfo | null> {
  const myAssignments = await prisma.classTeacherAssignment.findMany({
    where: {
      school_id: schoolId,
      teacher_id: teacherId,
      is_active: true,
    },
    include: {
      class: { select: { id: true, name: true, section: true } },
      teacher: { select: TEACHER_SELECT },
    },
  });

  if (myAssignments.length === 0) return null;

  // Prefer active acting cover first, then permanent
  const actingCandidate = myAssignments.find(
    (a) => isActingAssignmentActiveOnDate(a, targetDate) && isTeacherEligibleOnDate(a.teacher, targetDate)
  );
  if (actingCandidate) {
    return {
      classId: actingCandidate.class.id,
      className: actingCandidate.class.name,
      section: actingCandidate.class.section,
      assignmentId: actingCandidate.id,
      isActing: true,
      actingFrom: formatIsoDate(actingCandidate.from_date),
      actingUntil: formatIsoDate(actingCandidate.to_date),
    };
  }

  const permanentCandidate = myAssignments.find(
    (a) => a.type === 'PERMANENT' && a.is_active && isTeacherEligibleOnDate(a.teacher, targetDate)
  );
  if (!permanentCandidate) return null;

  // Check if another active acting teacher currently overrides this class
  const effective = await getActiveClassTeacherForClass(
    schoolId,
    permanentCandidate.class_id,
    targetDate
  );
  if (!effective || effective.teacherId !== teacherId) return null;

  return {
    classId: permanentCandidate.class.id,
    className: permanentCandidate.class.name,
    section: permanentCandidate.class.section,
    assignmentId: permanentCandidate.id,
    isActing: false,
    actingFrom: null,
    actingUntil: null,
  };
}

/**
 * Returns ALL class IDs where `teacherId` is currently the effective Class Teacher
 * (typically 0 or 1; supports the edge case where a permanent teacher of 6-A also
 * temporarily acts as cover for 7-B).
 */
export async function getActiveHomeroomClassIds(
  schoolId: string,
  teacherId: string,
  targetDate: Date = getTodayIstDate()
): Promise<ActiveHomeroomInfo[]> {
  const myAssignments = await prisma.classTeacherAssignment.findMany({
    where: {
      school_id: schoolId,
      teacher_id: teacherId,
      is_active: true,
    },
    include: {
      class: { select: { id: true, name: true, section: true } },
      teacher: { select: TEACHER_SELECT },
    },
  });

  const results: ActiveHomeroomInfo[] = [];
  const seen = new Set<string>();

  for (const a of myAssignments) {
    if (seen.has(a.class_id)) continue;
    const isActingNow =
      isActingAssignmentActiveOnDate(a, targetDate) &&
      isTeacherEligibleOnDate(a.teacher, targetDate);
    const isPermanentNow =
      a.type === 'PERMANENT' && a.is_active && isTeacherEligibleOnDate(a.teacher, targetDate);

    if (!isActingNow && !isPermanentNow) continue;

    if (isPermanentNow && !isActingNow) {
      const effective = await getActiveClassTeacherForClass(schoolId, a.class_id, targetDate);
      if (!effective || effective.teacherId !== teacherId) continue;
    }

    seen.add(a.class_id);
    results.push({
      classId: a.class.id,
      className: a.class.name,
      section: a.class.section,
      assignmentId: a.id,
      isActing: isActingNow,
      actingFrom: isActingNow ? formatIsoDate(a.from_date) : null,
      actingUntil: isActingNow ? formatIsoDate(a.to_date) : null,
    });
  }

  return results;
}

export async function getTeacherMappedSubjects(
  schoolId: string,
  teacherId: string
): Promise<
  Array<{
    id: string;
    classId: string;
    className: string;
    section: string;
    subjectId: string;
    subjectName: string;
    maxMarks: number;
  }>
> {
  const mappings = await prisma.subjectTeacherMapping.findMany({
    where: {
      school_id: schoolId,
      teacher_id: teacherId,
    },
    include: {
      class: { select: { id: true, name: true, section: true } },
      subject: { select: { id: true, name: true, max_marks: true } },
    },
    orderBy: [{ class: { name: 'asc' } }, { class: { section: 'asc' } }, { subject: { name: 'asc' } }],
  });

  return mappings.map((m) => ({
    id: m.id,
    classId: m.class.id,
    className: m.class.name,
    section: m.class.section,
    subjectId: m.subject.id,
    subjectName: m.subject.name,
    maxMarks: m.subject.max_marks,
  }));
}

export async function getTeacherAccessibleClassIds(
  schoolId: string,
  teacherId: string,
  targetDate: Date = getTodayIstDate()
): Promise<string[]> {
  const [homerooms, subjectMappings] = await Promise.all([
    getActiveHomeroomClassIds(schoolId, teacherId, targetDate),
    prisma.subjectTeacherMapping.findMany({
      where: { school_id: schoolId, teacher_id: teacherId },
      select: { class_id: true },
    }),
  ]);
  return Array.from(
    new Set([...homerooms.map((h) => h.classId), ...subjectMappings.map((s) => s.class_id)])
  );
}

/**
 * Single source of truth for attendance marking access.
 * - ADMIN_CLERK / SCHOOL_OWNER / SUPER_ADMIN: Always allowed (clerk fallback rule).
 * - TEACHER: False if suspended/dismissed/inactive on `targetDate`; otherwise true
 *   ONLY if holding active PERMANENT (without another teacher's active acting override)
 *   OR active TEMPORARY_ACTING covering `targetDate`.
 */
export async function canMarkAttendance(
  user: AclUser,
  classId: string,
  targetDate: Date = getTodayIstDate()
): Promise<boolean> {
  if (
    user.role === 'SUPER_ADMIN' ||
    user.role === 'SCHOOL_OWNER' ||
    user.role === 'ADMIN_CLERK'
  ) {
    return true;
  }
  if (user.role !== 'TEACHER') return false;

  const effective = await getActiveClassTeacherForClass(user.schoolId, classId, targetDate);
  return effective?.teacherId === user.userId;
}

/**
 * Single source of truth for marks entry edits.
 * - ADMIN_CLERK / SCHOOL_OWNER / SUPER_ADMIN: Always allowed (administrative corrections).
 * - TEACHER: True ONLY if a SubjectTeacherMapping exists for (schoolId, classId, subjectId, userId).
 *   Class Teachers do NOT get write access to unassigned or other teachers' subjects.
 */
export async function canEditSubjectMarks(
  user: AclUser,
  classId: string,
  subjectId: string
): Promise<boolean> {
  if (
    user.role === 'SUPER_ADMIN' ||
    user.role === 'SCHOOL_OWNER' ||
    user.role === 'ADMIN_CLERK'
  ) {
    return true;
  }
  if (user.role !== 'TEACHER') return false;

  const mapping = await prisma.subjectTeacherMapping.findFirst({
    where: {
      school_id: user.schoolId,
      class_id: classId,
      subject_id: subjectId,
      teacher_id: user.userId,
    },
    select: { id: true },
  });
  return mapping !== null;
}

/**
 * Single source of truth for read-only consolidated class marksheet access.
 */
export async function canViewConsolidatedMarksheet(
  user: AclUser,
  classId: string,
  targetDate: Date = getTodayIstDate()
): Promise<boolean> {
  if (
    user.role === 'SUPER_ADMIN' ||
    user.role === 'SCHOOL_OWNER' ||
    user.role === 'ADMIN_CLERK'
  ) {
    return true;
  }
  if (user.role !== 'TEACHER') return false;

  const effective = await getActiveClassTeacherForClass(user.schoolId, classId, targetDate);
  return effective?.teacherId === user.userId;
}

/**
 * Single source of truth for Student 360° read-only profile access (incl. parent phone).
 */
export async function canViewStudent360(
  user: AclUser,
  studentId: string,
  targetDate: Date = getTodayIstDate()
): Promise<boolean> {
  if (
    user.role === 'SUPER_ADMIN' ||
    user.role === 'SCHOOL_OWNER' ||
    user.role === 'ADMIN_CLERK'
  ) {
    return true;
  }
  if (user.role !== 'TEACHER') return false;

  const student = await prisma.student.findFirst({
    where: { id: studentId, school_id: user.schoolId },
    select: { class_id: true },
  });
  if (!student) return false;

  const effective = await getActiveClassTeacherForClass(
    user.schoolId,
    student.class_id,
    targetDate
  );
  return effective?.teacherId === user.userId;
}

export async function getOrphanClasses(
  schoolId: string,
  targetDate: Date = getTodayIstDate()
): Promise<OrphanClassInfo[]> {
  const classes = await prisma.class.findMany({
    where: { school_id: schoolId },
    include: {
      class_teacher_assignments: {
        where: { is_active: true },
        include: { teacher: { select: TEACHER_SELECT } },
      },
    },
    orderBy: [{ name: 'asc' }, { section: 'asc' }],
  });

  const orphans: OrphanClassInfo[] = [];

  for (const cls of classes) {
    const effective = resolveEffectiveClassTeacher(cls.class_teacher_assignments, targetDate);
    if (effective) continue;

    const perm = cls.class_teacher_assignments.find((a) => a.type === 'PERMANENT') ?? null;
    let reason: OrphanClassInfo['reason'] = 'UNASSIGNED';
    if (perm) {
      if (perm.teacher.is_permanently_dismissed) reason = 'TEACHER_DISMISSED';
      else if (!perm.teacher.is_active) reason = 'TEACHER_INACTIVE';
      else if (isUserSuspendedOnDate(perm.teacher, targetDate)) reason = 'TEACHER_SUSPENDED';
    }

    orphans.push({
      classId: cls.id,
      className: cls.name,
      section: cls.section,
      reason,
      permanentTeacher: perm
        ? {
            id: perm.teacher.id,
            fullName: perm.teacher.full_name,
            loginCode: perm.teacher.login_code,
            suspendedFrom: formatIsoDate(perm.teacher.suspended_from),
            suspendedTo: formatIsoDate(perm.teacher.suspended_to),
            suspensionReason: perm.teacher.suspension_reason,
          }
        : null,
    });
  }

  return orphans;
}
