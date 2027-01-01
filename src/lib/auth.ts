import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { UserRole } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { redis } from '@/lib/redis';

export const SESSION_COOKIE_NAME = 'jschool_session';

export interface SessionPayload {
  userId: string;
  schoolId: string;
  role: UserRole;
  loginCode: string;
  email: string | null;
  fullName: string;
  tokenVersion: number;
}

const VALID_ROLES: ReadonlySet<string> = new Set([
  'SUPER_ADMIN',
  'SCHOOL_OWNER',
  'ADMIN_CLERK',
  'TEACHER',
  'PARENT',
  'STUDENT',
]);

function getJwtSecret(): Uint8Array {
  const configured = process.env.JWT_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!configured || configured.length < 32) {
      throw new Error(
        'JWT_SECRET must be set to at least 32 characters in production.'
      );
    }
    return new TextEncoder().encode(configured);
  }
  const secret =
    configured || 'dev-jschool-secret-change-in-production-32chars';
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getJwtSecret());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), {
      algorithms: ['HS256'],
    });
    if (
      typeof payload.userId !== 'string' ||
      typeof payload.schoolId !== 'string' ||
      typeof payload.role !== 'string' ||
      !VALID_ROLES.has(payload.role) ||
      typeof payload.loginCode !== 'string' ||
      (payload.email !== null && typeof payload.email !== 'string') ||
      typeof payload.fullName !== 'string' ||
      typeof payload.tokenVersion !== 'number'
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      schoolId: payload.schoolId,
      role: payload.role as UserRole,
      loginCode: payload.loginCode,
      email: payload.email,
      fullName: payload.fullName,
      tokenVersion: payload.tokenVersion,
    };
  } catch {
    return null;
  }
}

function tokenVersionCacheKey(userId: string): string {
  return `user:tv:${userId}`;
}

export async function invalidateUserTokenVersionCache(
  userId: string
): Promise<void> {
  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
    if (redis.status === 'ready') {
      await redis.del(tokenVersionCacheKey(userId));
    }
  } catch {
    // Non-blocking
  }
}

async function isSessionVersionValid(session: SessionPayload): Promise<boolean> {
  const cacheKey = tokenVersionCacheKey(session.userId);
  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
    if (redis.status === 'ready') {
      const cached = await redis.get(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as { tv: number; active: boolean };
        return parsed.active && parsed.tv === session.tokenVersion;
      }
    }
  } catch {
    // Fall back to DB check
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { token_version: true, is_active: true },
  });
  if (!dbUser) return false;

  try {
    if (redis.status === 'ready') {
      await redis.set(
        cacheKey,
        JSON.stringify({ tv: dbUser.token_version, active: dbUser.is_active }),
        'EX',
        30
      );
    }
  } catch {
    // Non-blocking
  }

  return dbUser.is_active && dbUser.token_version === session.tokenVersion;
}

export async function getSessionUser(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const session = await verifySessionToken(token);
  if (!session) return null;
  const valid = await isSessionVersionValid(session);
  if (!valid) return null;
  return session;
}

export async function requireAuth(
  allowedRoles?: UserRole[]
): Promise<
  | { user: SessionPayload; errorResponse: null }
  | { user: null; errorResponse: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: 'Unauthorized: Please sign in.' },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: 'Forbidden: Insufficient permissions.' },
        { status: 403 }
      ),
    };
  }

  return { user, errorResponse: null };
}

export async function getTeacherAssignedClassIds(
  schoolId: string,
  teacherUserId: string
): Promise<string[]> {
  const [homerooms, subjects] = await Promise.all([
    prisma.class.findMany({
      where: { school_id: schoolId, class_teacher_id: teacherUserId },
      select: { id: true },
    }),
    prisma.subject.findMany({
      where: { school_id: schoolId, teacher_id: teacherUserId },
      select: { class_id: true },
    }),
  ]);
  return Array.from(
    new Set([...homerooms.map((c) => c.id), ...subjects.map((s) => s.class_id)])
  );
}

export async function getParentLinkedStudentIds(
  schoolId: string,
  parentUserId: string
): Promise<string[]> {
  const links = await prisma.parentStudent.findMany({
    where: { school_id: schoolId, parent_user_id: parentUserId },
    select: { student_id: true },
  });
  return links.map((l) => l.student_id);
}
