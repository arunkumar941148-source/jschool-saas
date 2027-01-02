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

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Returns the calendar date (YYYY-MM-DD) in Asia/Kolkata (UTC+05:30).
 */
export function getTodayIstIsoDate(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns a UTC-midnight Date representing today's calendar date in Asia/Kolkata,
 * safe for comparing against PostgreSQL `@db.Date` columns.
 */
export function getTodayIstDate(now: Date = new Date()): Date {
  return new Date(`${getTodayIstIsoDate(now)}T00:00:00.000Z`);
}

export function parseUtcDateOnly(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export function formatIsoDate(date: Date | null | undefined): string | null {
  if (!date) return null;
  return date.toISOString().slice(0, 10);
}

