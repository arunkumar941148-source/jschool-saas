export interface RusticationFields {
  is_permanently_rusticated: boolean;
  rusticated_from: Date | null;
  rusticated_to: Date | null;
  rustication_reason: string | null;
}

export interface SuspensionFields {
  is_active: boolean;
  is_permanently_dismissed: boolean;
  suspended_from: Date | null;
  suspended_to: Date | null;
  suspension_reason: string | null;
}

function toUtcDateOnlyMs(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function isDateInRange(
  targetDate: Date,
  from: Date | null,
  to: Date | null
): boolean {
  if (!from && !to) return false;
  const targetMs = toUtcDateOnlyMs(targetDate);
  const fromMs = from ? toUtcDateOnlyMs(from) : -Infinity;
  const toMs = to ? toUtcDateOnlyMs(to) : Infinity;
  return targetMs >= fromMs && targetMs <= toMs;
}

export function isStudentRusticatedOnDate(
  student: RusticationFields,
  date: Date
): boolean {
  if (student.is_permanently_rusticated) return true;
  return isDateInRange(date, student.rusticated_from, student.rusticated_to);
}

export function isUserSuspendedOnDate(
  user: SuspensionFields,
  date: Date
): boolean {
  if (user.is_permanently_dismissed) return false;
  return isDateInRange(date, user.suspended_from, user.suspended_to);
}

export function getStaffDisciplineStatus(
  user: SuspensionFields,
  today: Date = new Date()
): 'ACTIVE' | 'SUSPENDED' | 'DISMISSED' | 'INACTIVE' {
  if (user.is_permanently_dismissed) return 'DISMISSED';
  if (!user.is_active) return 'INACTIVE';
  if (isUserSuspendedOnDate(user, today)) return 'SUSPENDED';
  return 'ACTIVE';
}

export function getStudentRusticationStatus(
  student: RusticationFields,
  today: Date = new Date()
): 'ACTIVE' | 'SUSPENDED' | 'RUSTICATED' {
  if (student.is_permanently_rusticated) return 'RUSTICATED';
  if (isDateInRange(today, student.rusticated_from, student.rusticated_to)) {
    return 'SUSPENDED';
  }
  return 'ACTIVE';
}
