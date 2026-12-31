import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const { user, errorResponse } = await requireAuth(['PARENT']);
  if (errorResponse) return errorResponse;

  const links = await prisma.parentStudent.findMany({
    where: {
      school_id: user.schoolId,
      parent_user_id: user.userId,
      student: { is_active: true },
    },
    include: {
      student: {
        select: {
          id: true,
          full_name: true,
          admission_no: true,
          roll_no: true,
          class: { select: { id: true, name: true, section: true } },
        },
      },
    },
    orderBy: { student: { roll_no: 'asc' } },
  });

  return NextResponse.json({
    children: links.map((l) => ({
      id: l.student.id,
      fullName: l.student.full_name,
      admissionNo: l.student.admission_no,
      rollNo: l.student.roll_no,
      classId: l.student.class.id,
      className: l.student.class.name,
      section: l.student.class.section,
    })),
  });
}
