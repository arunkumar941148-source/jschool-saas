import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { updateSchoolSettingsSchema } from '@/lib/validation';

export async function GET() {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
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

  return NextResponse.json({ school });
}

export async function PATCH(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const body = await req.json();
  const parsed = updateSchoolSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid settings payload' },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const school = await prisma.school.update({
    where: { id: user.schoolId },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.address !== undefined ? { address: data.address } : {}),
      ...(data.academicYear !== undefined
        ? { academic_year: data.academicYear }
        : {}),
      ...(data.enableFeeAlerts !== undefined
        ? { enable_fee_alerts: data.enableFeeAlerts }
        : {}),
      ...(data.enableOnlineFees !== undefined
        ? { enable_online_fees: data.enableOnlineFees }
        : {}),
      ...(data.enableTicketing !== undefined
        ? { enable_ticketing: data.enableTicketing }
        : {}),
    },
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

  return NextResponse.json({ school });
}
