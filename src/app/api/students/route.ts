import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const classId = searchParams.get('classId');
  const search = searchParams.get('search')?.trim();

  const students = await prisma.student.findMany({
    where: {
      school_id: user.schoolId,
      is_active: true,
      ...(classId ? { class_id: classId } : {}),
      ...(search
        ? {
            OR: [
              { full_name: { contains: search, mode: 'insensitive' } },
              { admission_no: { contains: search, mode: 'insensitive' } },
              { parent_name: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: {
      class: {
        select: { id: true, name: true, section: true },
      },
    },
    orderBy: [{ class: { name: 'asc' } }, { roll_no: 'asc' }],
  });

  return NextResponse.json({ students });
}
