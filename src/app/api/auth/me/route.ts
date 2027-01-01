import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getHomeRouteForRole } from '@/lib/codes';

export async function GET() {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const school = await prisma.school.findUnique({
    where: { id: user.schoolId },
    select: {
      id: true,
      name: true,
      code: true,
      address: true,
      academic_year: true,
      enable_fee_alerts: true,
      enable_online_fees: true,
      enable_ticketing: true,
    },
  });

  if (!school) {
    return NextResponse.json({ error: 'School not found' }, { status: 404 });
  }

  const isOwner =
    user.role === 'SCHOOL_OWNER' || user.role === 'SUPER_ADMIN';
  const pendingApprovalsCount = isOwner
    ? await prisma.exam.count({
        where: { school_id: user.schoolId, is_published: false },
      })
    : 0;

  return NextResponse.json({
    user: {
      userId: user.userId,
      schoolId: user.schoolId,
      role: user.role,
      loginCode: user.loginCode,
      email: user.email,
      fullName: user.fullName,
    },
    school,
    homeRoute: getHomeRouteForRole(user.role),
    ...(isOwner ? { pendingApprovalsCount } : {}),
  });
}
