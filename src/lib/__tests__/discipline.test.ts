import { describe, it, expect } from 'vitest';
import {
  getStaffDisciplineStatus,
  getStudentRusticationStatus,
  isStudentRusticatedOnDate,
  isUserSuspendedOnDate,
} from '../discipline';

describe('discipline helpers', () => {
  const from = new Date('2026-12-28T00:00:00.000Z');
  const to = new Date('2027-01-03T00:00:00.000Z');

  it('detects permanent and date-range student rustication accurately', () => {
    const permanent = {
      is_permanently_rusticated: true,
      rusticated_from: null,
      rusticated_to: null,
      rustication_reason: 'Repeated violations',
    };
    expect(isStudentRusticatedOnDate(permanent, new Date('2026-12-31T00:00:00Z'))).toBe(true);
    expect(getStudentRusticationStatus(permanent)).toBe('RUSTICATED');

    const temporary = {
      is_permanently_rusticated: false,
      rusticated_from: from,
      rusticated_to: to,
      rustication_reason: 'Temporary suspension',
    };
    expect(isStudentRusticatedOnDate(temporary, new Date('2026-12-31T00:00:00Z'))).toBe(true);
    expect(isStudentRusticatedOnDate(temporary, new Date('2026-12-20T00:00:00Z'))).toBe(false);
    expect(isStudentRusticatedOnDate(temporary, new Date('2027-01-10T00:00:00Z'))).toBe(false);
    expect(getStudentRusticationStatus(temporary, new Date('2026-12-31T00:00:00Z'))).toBe('SUSPENDED');
  });

  it('detects staff active, suspended, and permanently dismissed statuses', () => {
    const active = {
      is_active: true,
      is_permanently_dismissed: false,
      suspended_from: null,
      suspended_to: null,
      suspension_reason: null,
    };
    expect(getStaffDisciplineStatus(active, new Date('2026-12-31T00:00:00Z'))).toBe('ACTIVE');

    const suspended = {
      ...active,
      suspended_from: from,
      suspended_to: to,
      suspension_reason: 'Inquiry',
    };
    expect(isUserSuspendedOnDate(suspended, new Date('2026-12-31T00:00:00Z'))).toBe(true);
    expect(getStaffDisciplineStatus(suspended, new Date('2026-12-31T00:00:00Z'))).toBe('SUSPENDED');
    expect(getStaffDisciplineStatus(suspended, new Date('2027-01-05T00:00:00Z'))).toBe('ACTIVE');

    const dismissed = {
      ...active,
      is_active: false,
      is_permanently_dismissed: true,
      suspension_reason: 'Gross misconduct',
    };
    expect(getStaffDisciplineStatus(dismissed, new Date('2026-12-31T00:00:00Z'))).toBe('DISMISSED');
    // Dismissed users are permanently revoked (not treated as temporary date-range suspension)
    expect(isUserSuspendedOnDate(dismissed, new Date('2026-12-31T00:00:00Z'))).toBe(false);

    const inactive = {
      ...active,
      is_active: false,
      is_permanently_dismissed: false,
    };
    expect(getStaffDisciplineStatus(inactive, new Date('2026-12-31T00:00:00Z'))).toBe('INACTIVE');
  });

  it('handles exact start/end boundary dates and open-ended ranges safely', () => {
    const temp = {
      is_permanently_rusticated: false,
      rusticated_from: from,
      rusticated_to: to,
      rustication_reason: 'Boundary check',
    };
    // Exact start and end dates are inclusive (regardless of time of day)
    expect(isStudentRusticatedOnDate(temp, new Date('2026-12-28T23:59:59Z'))).toBe(true);
    expect(isStudentRusticatedOnDate(temp, new Date('2027-01-03T00:00:00Z'))).toBe(true);
    expect(isStudentRusticatedOnDate(temp, new Date('2026-12-27T23:59:59Z'))).toBe(false);
    expect(isStudentRusticatedOnDate(temp, new Date('2027-01-04T00:00:00Z'))).toBe(false);

    // Null both ends means not suspended
    const emptyRange = {
      ...temp,
      rusticated_from: null,
      rusticated_to: null,
    };
    expect(isStudentRusticatedOnDate(emptyRange, new Date('2026-12-31T00:00:00Z'))).toBe(false);
    expect(getStudentRusticationStatus(emptyRange, new Date('2026-12-31T00:00:00Z'))).toBe('ACTIVE');

    // Open-ended start/end
    expect(
      isStudentRusticatedOnDate(
        { ...temp, rusticated_to: null },
        new Date('2027-06-01T00:00:00Z')
      )
    ).toBe(true);
    expect(
      isStudentRusticatedOnDate(
        { ...temp, rusticated_from: null },
        new Date('2027-01-01T00:00:00Z')
      )
    ).toBe(true);
  });
});
