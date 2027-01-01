import { NextRequest, NextResponse } from 'next/server';
import {
  hashPassword,
  invalidateUserTokenVersionCache,
  requireAuth,
} from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { generateRandomPin } from '@/lib/codes';
import {
  checkRateLimit,
  clearAuthLockoutForCode,
  rateLimitExceededResponse,
} from '@/lib/rateLimit';
import { resetPinSchema } from '@/lib/validation';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  const limit = await checkRateLimit(
    `reset-pin:${user.schoolId}:${user.userId}`,
    30,
    60
  );
  if (!limit.allowed) {
    return rateLimitExceededResponse(
      limit.retryAfterSeconds,
      'Too many PIN reset requests. Please wait before trying again.'
    );
  }

  const { userId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(userId)) {
    return NextResponse.json({ error: 'Invalid userId' }, { status: 400 });
  }

  let reason: string | undefined;
  try {
    const rawBody = await req.text();
    if (rawBody.trim()) {
      const parsed = resetPinSchema.safeParse(JSON.parse(rawBody));
      if (parsed.success) {
        reason = parsed.data.reason;
      }
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const target = await prisma.user.findFirst({
    where: {
      id: userId,
      school_id: user.schoolId,
    },
    select: {
      id: true,
      login_code: true,
      full_name: true,
      role: true,
    },
  });

  if (!target) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  if (target.role !== 'PARENT' && target.role !== 'STUDENT') {
    return NextResponse.json(
      { error: 'Forbidden: PIN reset applies only to PARENT and STUDENT accounts.' },
      { status: 403 }
    );
  }

  const newPin = generateRandomPin();
  const passwordHash = await hashPassword(newPin);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: target.id },
      data: {
        password_hash: passwordHash,
        token_version: { increment: 1 },
      },
    }),
    prisma.pinResetAudit.create({
      data: {
        school_id: user.schoolId,
        target_user_id: target.id,
        actor_user_id: user.userId,
        reason: reason ?? 'Clerk/Owner one-click PIN reset',
      },
    }),
  ]);

  await Promise.all([
    invalidateUserTokenVersionCache(target.id),
    clearAuthLockoutForCode(target.login_code),
  ]);

  return NextResponse.json(
    {
      ok: true,
      userId: target.id,
      loginCode: target.login_code,
      fullName: target.full_name,
      role: target.role,
      newPin,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
