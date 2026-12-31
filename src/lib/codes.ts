import crypto from 'crypto';
import type { Prisma, UserRole } from '@prisma/client';

export const ROLE_CHAR_MAP: Record<UserRole, string> = {
  SUPER_ADMIN: 'A',
  SCHOOL_OWNER: 'O',
  ADMIN_CLERK: 'C',
  TEACHER: 'T',
  PARENT: 'P',
  STUDENT: 'S',
};

export const HOME_ROUTE_MAP: Record<UserRole, string> = {
  SUPER_ADMIN: '/dashboard',
  SCHOOL_OWNER: '/dashboard',
  ADMIN_CLERK: '/clerk',
  TEACHER: '/attendance',
  PARENT: '/parent',
  STUDENT: '/student',
};

export function getHomeRouteForRole(role: UserRole): string {
  return HOME_ROUTE_MAP[role] ?? '/login';
}

export function normalizeLoginCode(input: string): string {
  return input.trim().toUpperCase();
}

export function formatLoginCode(
  schoolCode: string,
  role: UserRole,
  seq: number
): string {
  const prefix = schoolCode.trim().toUpperCase();
  const roleChar = ROLE_CHAR_MAP[role];
  const padded = String(seq).padStart(2, '0');
  return `${prefix}${roleChar}${padded}`;
}

export function normalizeParentPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

export function generateRandomPin(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export async function allocateNextLoginCode(
  tx: Prisma.TransactionClient,
  schoolId: string,
  schoolCode: string,
  role: UserRole
): Promise<string> {
  const counter = await tx.loginCodeCounter.upsert({
    where: {
      school_id_role: {
        school_id: schoolId,
        role,
      },
    },
    update: {
      last_number: { increment: 1 },
    },
    create: {
      school_id: schoolId,
      role,
      last_number: 1,
    },
  });

  return formatLoginCode(schoolCode, role, counter.last_number);
}
