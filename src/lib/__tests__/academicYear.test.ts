import { describe, it, expect } from 'vitest';
import { getAcademicYearDateRange, isValidIsoDate } from '../academicYear';

describe('academicYear helpers', () => {
  it('parses YYYY-YY format into Apr 1 - Mar 31 UTC bounds', () => {
    const { startDate, endDate } = getAcademicYearDateRange('2026-27');
    expect(startDate.toISOString().slice(0, 10)).toBe('2026-04-01');
    expect(endDate.toISOString().slice(0, 10)).toBe('2027-03-31');
  });

  it('parses YYYY-YYYY format into Apr 1 - Mar 31 UTC bounds', () => {
    const { startDate, endDate } = getAcademicYearDateRange('2025-2026');
    expect(startDate.toISOString().slice(0, 10)).toBe('2025-04-01');
    expect(endDate.toISOString().slice(0, 10)).toBe('2026-03-31');
  });

  it('validates YYYY-MM-DD date strings', () => {
    expect(isValidIsoDate('2026-12-31')).toBe(true);
    expect(isValidIsoDate('31-12-2026')).toBe(false);
    expect(isValidIsoDate('2026/12/31')).toBe(false);
  });
});
