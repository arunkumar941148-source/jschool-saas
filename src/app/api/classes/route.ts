import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const classes = await prisma.class.findMany({
    where: { school_id: user.schoolId },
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
