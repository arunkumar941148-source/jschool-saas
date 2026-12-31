import { NextResponse } from 'next/server';
import { getTeacherAssignedClassIds, requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
    'TEACHER',
  ]);
  if (errorResponse) return errorResponse;

  const allowedClassIds =
    user.role === 'TEACHER'
      ? await getTeacherAssignedClassIds(user.schoolId, user.userId)
      : null;

  const classes = await prisma.class.findMany({
    where: {
      school_id: user.schoolId,
      ...(allowedClassIds ? { id: { in: allowedClassIds } } : {}),
    },
    include: {
      subjects: {
        orderBy: { name: 'asc' },
      },
      _count: {
        select: { students: true },
      },
    },
    orderBy: [{ name: 'asc' }, { section: 'asc' }],
  });

  return NextResponse.json({ classes });
}
