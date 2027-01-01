import { describe, it, expect } from 'vitest';
import {
  PRAISE_VISIBILITY_OPTIONS,
  getDefaultVisibilityForRecipient,
  isVisibilityAllowedForRecipient,
  getStartOfTodayIST,
  getSecondsUntilNextISTMidnight,
  canUserViewPraise,
  buildPraiseAclWhere,
} from '../praise';
import { updatePraiseSchema } from '../validation';

describe('praise visibility helpers', () => {
  it('never labels any visibility option as Public', () => {
    for (const opt of Object.values(PRAISE_VISIBILITY_OPTIONS)) {
      expect(opt.label.toLowerCase()).not.toContain('public');
      expect(opt.helperText.toLowerCase()).not.toContain('public');
    }
  });

  it('provides role-smart defaults and enforces recipient compatibility', () => {
    expect(getDefaultVisibilityForRecipient('TEACHER')).toBe('STAFF_WALL');
    expect(getDefaultVisibilityForRecipient('STUDENT')).toBe('PARENT_SCOPED');

    expect(isVisibilityAllowedForRecipient('TEACHER', 'STAFF_WALL')).toBe(true);
    expect(isVisibilityAllowedForRecipient('TEACHER', 'PRIVATE')).toBe(true);
    expect(isVisibilityAllowedForRecipient('TEACHER', 'CAMPUS_WALL')).toBe(true);
    expect(isVisibilityAllowedForRecipient('TEACHER', 'PARENT_SCOPED')).toBe(false);
    expect(isVisibilityAllowedForRecipient('TEACHER', 'HALL_OF_FAME')).toBe(false);

    expect(isVisibilityAllowedForRecipient('STUDENT', 'PARENT_SCOPED')).toBe(true);
    expect(isVisibilityAllowedForRecipient('STUDENT', 'PRIVATE')).toBe(true);
    expect(isVisibilityAllowedForRecipient('STUDENT', 'CAMPUS_WALL')).toBe(true);
    expect(isVisibilityAllowedForRecipient('STUDENT', 'HALL_OF_FAME')).toBe(true);
    expect(isVisibilityAllowedForRecipient('STUDENT', 'STAFF_WALL')).toBe(false);
  });

  it('computes exact IST (UTC+05:30) day boundaries', () => {
    // 2027-01-01 18:00:00 UTC === 2027-01-01 23:30:00 IST
    const beforeMidnightIST = new Date('2027-01-01T18:00:00.000Z');
    expect(getStartOfTodayIST(beforeMidnightIST).toISOString()).toBe(
      '2026-12-31T18:30:00.000Z'
    );
    expect(getSecondsUntilNextISTMidnight(beforeMidnightIST)).toBe(1800);

    // 2027-01-01 18:45:00 UTC === 2027-01-02 00:15:00 IST
    const afterMidnightIST = new Date('2027-01-01T18:45:00.000Z');
    expect(getStartOfTodayIST(afterMidnightIST).toISOString()).toBe(
      '2027-01-01T18:30:00.000Z'
    );
  });

  it('enforces ACL matrix across roles, tenants, and revoked records', () => {
    const schoolA = 'school-a';
    const schoolB = 'school-b';

    const campusPraise = {
      school_id: schoolA,
      visibility: 'CAMPUS_WALL' as const,
      student_id: 'stu-1',
      user_id: null,
      revoked_at: null,
    };

    expect(
      canUserViewPraise(campusPraise, { role: 'SCHOOL_OWNER', schoolId: schoolA, userId: 'o1' })
    ).toBe(true);
    expect(
      canUserViewPraise(campusPraise, { role: 'TEACHER', schoolId: schoolA, userId: 't1' })
    ).toBe(true);
    expect(
      canUserViewPraise(campusPraise, { role: 'ADMIN_CLERK', schoolId: schoolA, userId: 'c1' })
    ).toBe(true);
    expect(
      canUserViewPraise(campusPraise, { role: 'STUDENT', schoolId: schoolA, userId: 's2', studentId: 'stu-2' })
    ).toBe(true);
    // Parents excluded from CAMPUS_WALL
    expect(
      canUserViewPraise(campusPraise, { role: 'PARENT', schoolId: schoolA, userId: 'p1', linkedStudentIds: ['stu-1'] })
    ).toBe(false);
    // Cross-tenant denied
    expect(
      canUserViewPraise(campusPraise, { role: 'SCHOOL_OWNER', schoolId: schoolB, userId: 'o2' })
    ).toBe(false);

    // Revoked praise hidden from non-owners, visible to owner for audit
    const revokedPraise = { ...campusPraise, revoked_at: new Date() };
    expect(
      canUserViewPraise(revokedPraise, { role: 'STUDENT', schoolId: schoolA, userId: 's1', studentId: 'stu-1' })
    ).toBe(false);
    expect(
      canUserViewPraise(revokedPraise, { role: 'SCHOOL_OWNER', schoolId: schoolA, userId: 'o1' })
    ).toBe(true);

    // Parent with no linked students gets null where clause
    expect(
      buildPraiseAclWhere({ role: 'PARENT', schoolId: schoolA, userId: 'p-empty', linkedStudentIds: [] })
    ).toBeNull();
  });

  it('validates updatePraiseSchema inputs', () => {
    expect(updatePraiseSchema.safeParse({ visibility: 'CAMPUS_WALL' }).success).toBe(true);
    expect(updatePraiseSchema.safeParse({ revoked: true }).success).toBe(true);
    expect(updatePraiseSchema.safeParse({ action: 'CLAP' }).success).toBe(true);
    expect(updatePraiseSchema.safeParse({}).success).toBe(false);
  });
});
