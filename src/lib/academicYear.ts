/**
 * Parses an Indian academic year string like "2026-27" or "2026-2027"
 * into UTC inclusive date bounds: Apr 1 startYear -> Mar 31 startYear+1.
 */
export function getAcademicYearDateRange(academicYear: string): {
  startDate: Date;
  endDate: Date;
} {
  const match = academicYear.trim().match(/^(\d{4})-/);
  const now = new Date();
  const fallbackStartYear =
    now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const startYear = match ? Number(match[1]) : fallbackStartYear;

  return {
    startDate: new Date(Date.UTC(startYear, 3, 1)), // Apr 1
    endDate: new Date(Date.UTC(startYear + 1, 2, 31)), // Mar 31
  };
}

export function getTodayUtcDate(): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
}

export function isValidIsoDate(dateStr: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}
