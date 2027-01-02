export type PraiseVisibilityValue =
  | 'PRIVATE'
  | 'PARENT_SCOPED'
  | 'STAFF_WALL'
  | 'CAMPUS_WALL'
  | 'HALL_OF_FAME';

export interface PraiseVisibilityOption {
  value: PraiseVisibilityValue;
  label: string;
  helperText: string;
  badgeClass: string;
}

// IMPORTANT: Never label any option "Public" — praise is strictly tenant-scoped.
export const PRAISE_VISIBILITY_OPTIONS: Record<
  PraiseVisibilityValue,
  PraiseVisibilityOption
> = {
  PRIVATE: {
    value: 'PRIVATE',
    label: 'Private',
    helperText: 'Visible only to the recipient and Principal.',
    badgeClass: 'bg-slate-100 text-slate-700 ring-slate-200',
  },
  PARENT_SCOPED: {
    value: 'PARENT_SCOPED',
    label: 'Direct + Parent',
    helperText:
      'Visible only to this student, their linked parent(s), and Principal.',
    badgeClass: 'bg-blue-50 text-blue-700 ring-blue-200',
  },
  STAFF_WALL: {
    value: 'STAFF_WALL',
    label: 'Staff Wall',
    helperText: 'Visible to Principal, teachers, and staff in this school.',
    badgeClass: 'bg-teal-50 text-teal-800 ring-teal-200',
  },
  CAMPUS_WALL: {
    value: 'CAMPUS_WALL',
    label: 'Campus Wall',
    helperText:
      'Visible to Principal, teachers, staff, and all students in this school (parents excluded).',
    badgeClass: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  },
  HALL_OF_FAME: {
    value: 'HALL_OF_FAME',
    label: 'Hall of Fame',
    helperText:
      'Visible to Principal, teachers, the praised student, and their linked parent(s).',
    badgeClass: 'bg-amber-50 text-amber-800 ring-amber-200',
  },
};

export const TEACHER_VISIBILITY_OPTIONS: PraiseVisibilityValue[] = [
  'STAFF_WALL',
  'PRIVATE',
  'CAMPUS_WALL',
];

export const STUDENT_VISIBILITY_OPTIONS: PraiseVisibilityValue[] = [
  'PARENT_SCOPED',
  'PRIVATE',
  'CAMPUS_WALL',
  'HALL_OF_FAME',
];

export function getDefaultVisibilityForRecipient(
  recipientType: 'STUDENT' | 'TEACHER'
): PraiseVisibilityValue {
  return recipientType === 'TEACHER' ? 'STAFF_WALL' : 'PARENT_SCOPED';
}

export function isVisibilityAllowedForRecipient(
  recipientType: 'STUDENT' | 'TEACHER',
  visibility: PraiseVisibilityValue | string
): boolean {
  if (recipientType === 'TEACHER') {
    return (TEACHER_VISIBILITY_OPTIONS as string[]).includes(visibility);
  }
  return (STUDENT_VISIBILITY_OPTIONS as string[]).includes(visibility);
}
