import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { UserRole } from '@prisma/client';

export const SESSION_COOKIE_NAME = 'jschool_session';

export interface SessionPayload {
  userId: string;
  schoolId: string;
  role: UserRole;
  email: string;
  fullName: string;
}

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET || 'dev-jschool-secret-change-in-production-32chars';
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
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      typeof payload.userId !== 'string' ||
      typeof payload.schoolId !== 'string' ||
      typeof payload.role !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.fullName !== 'string'
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      schoolId: payload.schoolId,
      role: payload.role as UserRole,
      email: payload.email,
      fullName: payload.fullName,
    };
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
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
