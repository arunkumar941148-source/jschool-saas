import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { loginSchema } from '@/lib/validation';
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from '@/lib/auth';
import { getHomeRouteForRole, normalizeLoginCode } from '@/lib/codes';
import {
  checkAuthRateLimit,
  clearAuthFailurePair,
  getClientIp,
  recordAuthFailure,
} from '@/lib/rateLimit';

const GENERIC_AUTH_ERROR = 'Invalid User ID or PIN/Password';

export async function POST(req: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON body' },
        { status: 400 }
      );
    }
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid credentials' },
        { status: 400 }
      );
    }

    const loginCode = normalizeLoginCode(parsed.data.loginCode);
    const password = parsed.data.password;
    const ip = getClientIp(req);

    const rateCheck = await checkAuthRateLimit(ip, loginCode);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Too many failed login attempts. Please try again in ${Math.ceil(
            rateCheck.retryAfterSeconds / 60
          )} minute(s).`,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateCheck.retryAfterSeconds),
          },
        }
      );
    }

    const user = await prisma.user.findUnique({
      where: { login_code: loginCode },
      include: {
        school: {
          select: {
            id: true,
            name: true,
            code: true,
            academic_year: true,
            enable_fee_alerts: true,
            enable_online_fees: true,
            enable_ticketing: true,
          },
        },
      },
    });

    if (!user) {
      await recordAuthFailure(ip, loginCode);
      return NextResponse.json({ error: GENERIC_AUTH_ERROR }, { status: 401 });
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      await recordAuthFailure(ip, loginCode);
      return NextResponse.json({ error: GENERIC_AUTH_ERROR }, { status: 401 });
    }

    if (user.is_permanently_dismissed) {
      return NextResponse.json(
        {
          error: user.suspension_reason
            ? `Account permanently dismissed: ${user.suspension_reason}`
            : 'Account permanently dismissed by school administration.',
        },
        { status: 403 }
      );
    }

    if (!user.is_active) {
      await recordAuthFailure(ip, loginCode);
      return NextResponse.json({ error: GENERIC_AUTH_ERROR }, { status: 401 });
    }

    await clearAuthFailurePair(ip, loginCode);

    const token = await signSessionToken({
      userId: user.id,
      schoolId: user.school_id,
      role: user.role,
      loginCode: user.login_code,
      email: user.email,
      fullName: user.full_name,
      tokenVersion: user.token_version,
    });

    const redirectTo = getHomeRouteForRole(user.role);

    const response = NextResponse.json({
      redirectTo,
      user: {
        id: user.id,
        loginCode: user.login_code,
        fullName: user.full_name,
        email: user.email,
        role: user.role,
        schoolId: user.school_id,
      },
      school: user.school,
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7, // 7 days
      secure: process.env.NODE_ENV === 'production',
    });

    return response;
  } catch (err) {
    console.error('[Auth Login] error:', err);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
