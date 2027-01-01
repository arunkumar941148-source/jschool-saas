import type { Prisma, PraiseVisibility, UserRole } from '@prisma/client';
import { redis } from '@/lib/redis';
import type { PraiseVisibilityValue } from './praiseMeta';

export {
  PRAISE_VISIBILITY_OPTIONS,
  TEACHER_VISIBILITY_OPTIONS,
  STUDENT_VISIBILITY_OPTIONS,
  getDefaultVisibilityForRecipient,
  isVisibilityAllowedForRecipient,
  type PraiseVisibilityValue,
  type PraiseVisibilityOption,
} from './praiseMeta';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // Asia/Kolkata is fixed UTC+05:30 (no DST)
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Returns the UTC Date corresponding to 00:00:00.000 Asia/Kolkata for the given instant.
 */
export function getStartOfTodayIST(now: Date = new Date()): Date {
  const istShiftedMs = now.getTime() + IST_OFFSET_MS;
  const startOfIstDayShifted = Math.floor(istShiftedMs / MS_PER_DAY) * MS_PER_DAY;
  return new Date(startOfIstDayShifted - IST_OFFSET_MS);
}

/**
 * Returns seconds remaining until the next 00:00:00 Asia/Kolkata (minimum 60s).
 */
export function getSecondsUntilNextISTMidnight(now: Date = new Date()): number {
  const startToday = getStartOfTodayIST(now);
  const nextMidnight = startToday.getTime() + MS_PER_DAY;
  const diffSec = Math.floor((nextMidnight - now.getTime()) / 1000);
  return Math.max(60, diffSec);
}

export interface PraiseAclInput {
  role: UserRole;
  schoolId: string;
  userId: string;
  studentId?: string | null;
  linkedStudentIds?: string[];
  scope?: 'all' | 'today';
  visibilityFilter?: PraiseVisibilityValue | null;
  recipientStudentId?: string | null;
  recipientUserId?: string | null;
  now?: Date;
}

/**
 * Builds strict Prisma `where` clause enforcing:
 *  1. Hard tenant isolation (`school_id`)
 *  2. `revoked_at IS NULL` for non-owners (and on `?scope=today` strip)
 *  3. Exact role-based visibility ACL predicates per praise_visibility_spec.md v1.1
 */
export function buildPraiseAclWhere(
  input: PraiseAclInput
): Prisma.PraiseWhereInput | null {
  const {
    role,
    schoolId,
    userId,
    studentId = null,
    linkedStudentIds = [],
    scope = 'all',
    visibilityFilter = null,
    recipientStudentId = null,
    recipientUserId = null,
    now,
  } = input;

  const baseAnd: Prisma.PraiseWhereInput[] = [{ school_id: schoolId }];

  if (scope === 'today') {
    baseAnd.push({ created_at: { gte: getStartOfTodayIST(now) } });
    // Spec Section 3: Today strip always excludes revoked praises
    baseAnd.push({ revoked_at: null });
  }

  if (visibilityFilter) {
    baseAnd.push({ visibility: visibilityFilter });
  }

  if (role === 'SCHOOL_OWNER' || role === 'SUPER_ADMIN') {
    if (recipientStudentId) baseAnd.push({ student_id: recipientStudentId });
    if (recipientUserId) baseAnd.push({ user_id: recipientUserId });
    return { AND: baseAnd };
  }

  // Non-owners never see soft-revoked praises
  if (scope !== 'today') {
    baseAnd.push({ revoked_at: null });
  }

  if (role === 'TEACHER') {
    baseAnd.push({
      OR: [
        { visibility: { in: ['STAFF_WALL', 'CAMPUS_WALL', 'HALL_OF_FAME'] } },
        { visibility: 'PRIVATE', user_id: userId },
      ],
    });
    if (recipientStudentId) baseAnd.push({ student_id: recipientStudentId });
    if (recipientUserId) baseAnd.push({ user_id: recipientUserId });
    return { AND: baseAnd };
  }

  if (role === 'ADMIN_CLERK') {
    baseAnd.push({
      OR: [
        { visibility: { in: ['STAFF_WALL', 'CAMPUS_WALL'] } },
        { visibility: 'PRIVATE', user_id: userId },
      ],
    });
    if (recipientStudentId) baseAnd.push({ student_id: recipientStudentId });
    if (recipientUserId) baseAnd.push({ user_id: recipientUserId });
    return { AND: baseAnd };
  }

  if (role === 'STUDENT') {
    if (!studentId) {
      // Student without linked student profile can only see CAMPUS_WALL
      baseAnd.push({ visibility: 'CAMPUS_WALL' });
    } else {
      baseAnd.push({
        OR: [
          { visibility: 'CAMPUS_WALL' },
          {
            visibility: { in: ['PRIVATE', 'PARENT_SCOPED', 'HALL_OF_FAME'] },
            student_id: studentId,
          },
        ],
      });
    }
    return { AND: baseAnd };
  }

  if (role === 'PARENT') {
    if (linkedStudentIds.length === 0) return null;
    const scopedStudentIds = recipientStudentId
      ? linkedStudentIds.includes(recipientStudentId)
        ? [recipientStudentId]
        : []
      : linkedStudentIds;
    if (scopedStudentIds.length === 0) return null;
    baseAnd.push({
      visibility: { in: ['PARENT_SCOPED', 'HALL_OF_FAME'] },
      student_id: { in: scopedStudentIds },
    });
    return { AND: baseAnd };
  }

  return null;
}

export function canUserViewPraise(
  praise: {
    school_id: string;
    visibility: PraiseVisibility;
    student_id: string | null;
    user_id: string | null;
    revoked_at: Date | null;
  },
  viewer: {
    role: UserRole;
    schoolId: string;
    userId: string;
    studentId?: string | null;
    linkedStudentIds?: string[];
  }
): boolean {
  if (praise.school_id !== viewer.schoolId) return false;
  if (viewer.role === 'SCHOOL_OWNER' || viewer.role === 'SUPER_ADMIN') {
    return true;
  }
  if (praise.revoked_at !== null) return false;

  if (viewer.role === 'TEACHER') {
    return (
      praise.visibility === 'STAFF_WALL' ||
      praise.visibility === 'CAMPUS_WALL' ||
      praise.visibility === 'HALL_OF_FAME' ||
      (praise.visibility === 'PRIVATE' && praise.user_id === viewer.userId)
    );
  }
  if (viewer.role === 'ADMIN_CLERK') {
    return (
      praise.visibility === 'STAFF_WALL' ||
      praise.visibility === 'CAMPUS_WALL' ||
      (praise.visibility === 'PRIVATE' && praise.user_id === viewer.userId)
    );
  }
  if (viewer.role === 'STUDENT') {
    if (praise.visibility === 'CAMPUS_WALL') return true;
    return (
      Boolean(viewer.studentId) &&
      praise.student_id === viewer.studentId &&
      (praise.visibility === 'PRIVATE' ||
        praise.visibility === 'PARENT_SCOPED' ||
        praise.visibility === 'HALL_OF_FAME')
    );
  }
  if (viewer.role === 'PARENT') {
    return (
      Boolean(praise.student_id) &&
      (viewer.linkedStudentIds ?? []).includes(praise.student_id!) &&
      (praise.visibility === 'PARENT_SCOPED' ||
        praise.visibility === 'HALL_OF_FAME')
    );
  }
  return false;
}

export function buildPraiseCacheKey(
  schoolId: string,
  bucket: string,
  roleScope: string
): string {
  return `praise_feed:${schoolId}:${bucket}:${roleScope}`;
}

export async function invalidatePraiseCaches(schoolId: string): Promise<void> {
  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
    if (redis.status !== 'ready') return;

    const pattern = `praise_feed:${schoolId}:*`;
    let cursor = '0';
    do {
      const [nextCursor, keys] = await redis.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        100
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } while (cursor !== '0');
  } catch {
    // Non-blocking cache invalidation
  }
}
