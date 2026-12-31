import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { buildStudentDashboardPayload } from '@/lib/portal';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ studentId: string }> }
) {
  const { user, errorResponse } = await requireAuth(['PARENT']);
  if (errorResponse) return errorResponse;

  const { studentId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(studentId)) {
    return NextResponse.json({ error: 'Invalid studentId' }, { status: 400 });
  }

  const link = await prisma.parentStudent.findFirst({
    where: {
      school_id: user.schoolId,
      parent_user_id: user.userId,
      student_id: studentId,
    },
    select: { id: true },
  });

  if (!link) {
    return NextResponse.json(
      { error: 'Forbidden: Student is not linked to this parent account.' },
      { status: 403 }
    );
  }

  const payload = await buildStudentDashboardPayload(user.schoolId, studentId, {
    includeFeeStatus: true,
    parentUserId: user.userId,
  });

  if (!payload) {
    return NextResponse.json({ error: 'Student not found' }, { status: 404 });
  }

  return NextResponse.json(payload);
}
