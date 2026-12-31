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
  });
});
