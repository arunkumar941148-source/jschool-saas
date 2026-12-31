import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { buildStudentDashboardPayload } from '@/lib/portal';

export async function GET() {
  const { user, errorResponse } = await requireAuth(['STUDENT']);
  if (errorResponse) return errorResponse;

  const student = await prisma.student.findFirst({
    where: {
      school_id: user.schoolId,
      user_id: user.userId,
      is_active: true,
    },
    select: { id: true },
  });

  if (!student) {
    return NextResponse.json(
      { error: 'Student profile not found for this account.' },
      { status: 404 }
    );
  }

  // Strictly exclude Fee Status fields for STUDENT role
  const payload = await buildStudentDashboardPayload(user.schoolId, student.id, {
    includeFeeStatus: false,
  });

  if (!payload) {
    return NextResponse.json({ error: 'Student not found' }, { status: 404 });
  }

  return NextResponse.json(payload);
}
