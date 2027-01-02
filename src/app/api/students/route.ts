import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getTodayIstDate } from '@/lib/academicYear';
import {
  getActiveHomeroomClassIds,
  getTeacherAccessibleClassIds,
} from '@/lib/teacherAcl';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
    'TEACHER',
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const classId = searchParams.get('classId');
  const search = searchParams.get('search')?.trim();

  let allowedClassIds: string[] | null = null;
  const homeroomClassIdSet = new Set<string>();
  if (user.role === 'TEACHER') {
    const todayIst = getTodayIstDate();
    const [accessible, homerooms] = await Promise.all([
      getTeacherAccessibleClassIds(user.schoolId, user.userId, todayIst),
      getActiveHomeroomClassIds(user.schoolId, user.userId, todayIst),
    ]);
    allowedClassIds = accessible;
    for (const h of homerooms) homeroomClassIdSet.add(h.classId);

    if (classId && !allowedClassIds.includes(classId)) {
      return NextResponse.json(
        { error: 'Forbidden: Class not assigned to teacher.' },
        { status: 403 }
      );
    }
  }

  const rollNoCandidate =
    search && /^\d+$/.test(search) ? Number(search) : null;

  const students = await prisma.student.findMany({
    where: {
      school_id: user.schoolId,
      is_active: true,
      ...(classId
        ? { class_id: classId }
        : allowedClassIds
        ? { class_id: { in: allowedClassIds } }
        : {}),
      ...(search
        ? {
            OR: [
              { full_name: { contains: search, mode: 'insensitive' } },
              { admission_no: { contains: search, mode: 'insensitive' } },
              { parent_name: { contains: search, mode: 'insensitive' } },
              ...(rollNoCandidate !== null && Number.isSafeInteger(rollNoCandidate)
                ? [{ roll_no: rollNoCandidate }]
                : []),
            ],
          }
        : {}),
    },
    include: {
      class: {
        select: { id: true, name: true, section: true },
      },
      user: {
        select: { id: true, login_code: true, is_active: true },
      },
      parent_links: {
        select: {
          parent: {
            select: { id: true, login_code: true, full_name: true, is_active: true },
          },
        },
      },
    },
    orderBy: [{ class: { name: 'asc' } }, { roll_no: 'asc' }],
  });

  return NextResponse.json({
    students: students.map((st) => ({
      ...st,
      canView360:
        user.role !== 'TEACHER' || homeroomClassIdSet.has(st.class_id),
    })),
  });
}
