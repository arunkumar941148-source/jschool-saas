import { describe, expect, it } from 'vitest';
import {
  isActingAssignmentActiveOnDate,
  isTeacherEligibleOnDate,
  resolveEffectiveClassTeacher,
  type AssignmentTeacherSnapshot,
  type ClassTeacherAssignmentRecord,
} from '../teacherAcl';
import { getTodayIstIsoDate, parseUtcDateOnly } from '../academicYear';

function makeTeacher(overrides: Partial<AssignmentTeacherSnapshot> = {}): AssignmentTeacherSnapshot {
  return {
    id: 'teacher-a',
    full_name: 'Teacher A',
    login_code: 'GSAT01',
    is_active: true,
    is_permanently_dismissed: false,
    suspended_from: null,
    suspended_to: null,
    suspension_reason: null,
    ...overrides,
  };
}

function makeAssignment(
  overrides: Partial<ClassTeacherAssignmentRecord> = {}
): ClassTeacherAssignmentRecord {
  const teacher = overrides.teacher ?? makeTeacher({ id: overrides.teacher_id ?? 'teacher-a' });
  return {
    id: 'assign-1',
    school_id: 'school-1',
    class_id: 'class-7a',
    teacher_id: teacher.id,
    type: 'PERMANENT',
    from_date: null,
    to_date: null,
    is_active: true,
    teacher,
    ...overrides,
  };
}

describe('teacherAcl pure resolvers', () => {
  it('marks suspended, dismissed, and inactive teachers ineligible on affected dates', () => {
    const active = makeTeacher();
    expect(isTeacherEligibleOnDate(active, parseUtcDateOnly('2027-01-10'))).toBe(true);

    const dismissed = makeTeacher({ is_permanently_dismissed: true });
    expect(isTeacherEligibleOnDate(dismissed, parseUtcDateOnly('2027-01-10'))).toBe(false);

    const inactive = makeTeacher({ is_active: false });
    expect(isTeacherEligibleOnDate(inactive, parseUtcDateOnly('2027-01-10'))).toBe(false);

    const suspended = makeTeacher({
      suspended_from: parseUtcDateOnly('2027-01-10'),
      suspended_to: parseUtcDateOnly('2027-01-15'),
      suspension_reason: 'Review',
    });
    expect(isTeacherEligibleOnDate(suspended, parseUtcDateOnly('2027-01-09'))).toBe(true);
    expect(isTeacherEligibleOnDate(suspended, parseUtcDateOnly('2027-01-10'))).toBe(false);
    expect(isTeacherEligibleOnDate(suspended, parseUtcDateOnly('2027-01-15'))).toBe(false);
    expect(isTeacherEligibleOnDate(suspended, parseUtcDateOnly('2027-01-16'))).toBe(true);
  });

  it('activates temporary acting cover strictly within [from_date, to_date] inclusive', () => {
    const acting = makeAssignment({
      id: 'acting-1',
      type: 'TEMPORARY_ACTING',
      from_date: parseUtcDateOnly('2027-01-10'),
      to_date: parseUtcDateOnly('2027-01-15'),
    });
    expect(isActingAssignmentActiveOnDate(acting, parseUtcDateOnly('2027-01-09'))).toBe(false);
    expect(isActingAssignmentActiveOnDate(acting, parseUtcDateOnly('2027-01-10'))).toBe(true);
    expect(isActingAssignmentActiveOnDate(acting, parseUtcDateOnly('2027-01-15'))).toBe(true);
    expect(isActingAssignmentActiveOnDate(acting, parseUtcDateOnly('2027-01-16'))).toBe(false);
  });

  it('prefers eligible TEMPORARY_ACTING substitute over PERMANENT teacher and reverts after expiry', () => {
    const teacherA = makeTeacher({
      id: 't-a',
      full_name: 'Priya',
      login_code: 'GSAT01',
      suspended_from: parseUtcDateOnly('2027-01-10'),
      suspended_to: parseUtcDateOnly('2027-01-15'),
    });
    const teacherB = makeTeacher({
      id: 't-b',
      full_name: 'Vikram',
      login_code: 'GSAT02',
    });

    const records: ClassTeacherAssignmentRecord[] = [
      makeAssignment({ id: 'perm-1', teacher_id: teacherA.id, teacher: teacherA, type: 'PERMANENT' }),
      makeAssignment({
        id: 'act-1',
        teacher_id: teacherB.id,
        teacher: teacherB,
        type: 'TEMPORARY_ACTING',
        from_date: parseUtcDateOnly('2027-01-10'),
        to_date: parseUtcDateOnly('2027-01-15'),
      }),
    ];

    const before = resolveEffectiveClassTeacher(records, parseUtcDateOnly('2027-01-09'));
    expect(before?.teacherId).toBe('t-a');
    expect(before?.isActing).toBe(false);

    const during = resolveEffectiveClassTeacher(records, parseUtcDateOnly('2027-01-12'));
    expect(during?.teacherId).toBe('t-b');
    expect(during?.isActing).toBe(true);
    expect(during?.toDate).toBe('2027-01-15');

    const after = resolveEffectiveClassTeacher(records, parseUtcDateOnly('2027-01-16'));
    expect(after?.teacherId).toBe('t-a');
    expect(after?.isActing).toBe(false);
  });

  it('returns null (orphan class) when permanent teacher is suspended and no acting cover exists', () => {
    const suspendedTeacher = makeTeacher({
      id: 't-a',
      suspended_from: parseUtcDateOnly('2027-01-10'),
      suspended_to: parseUtcDateOnly('2027-01-12'),
    });
    const records = [makeAssignment({ teacher: suspendedTeacher, teacher_id: 't-a' })];
    expect(resolveEffectiveClassTeacher(records, parseUtcDateOnly('2027-01-11'))).toBeNull();
  });

  it('computes Asia/Kolkata calendar date correctly across UTC midnight', () => {
    // 2027-01-01 20:00 UTC is 2027-01-02 01:30 IST
    expect(getTodayIstIsoDate(new Date('2027-01-01T20:00:00.000Z'))).toBe('2027-01-02');
    // 2027-01-01 18:00 UTC is 2027-01-01 23:30 IST
    expect(getTodayIstIsoDate(new Date('2027-01-01T18:00:00.000Z'))).toBe('2027-01-01');
  });
});
