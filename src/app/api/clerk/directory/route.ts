import { NextRequest, NextResponse } from 'next/server';
import { UserRole } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const search = searchParams.get('search')?.trim() || '';
  const roleParam = searchParams.get('role')?.toUpperCase();
  const roleFilter: UserRole[] =
    roleParam === 'PARENT'
      ? [UserRole.PARENT]
      : roleParam === 'STUDENT'
      ? [UserRole.STUDENT]
      : [UserRole.PARENT, UserRole.STUDENT];

  const users = await prisma.user.findMany({
    where: {
      school_id: user.schoolId,
      role: { in: roleFilter },
      ...(search
        ? {
            OR: [
              { login_code: { contains: search, mode: 'insensitive' } },
              { full_name: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      login_code: true,
      full_name: true,
      phone: true,
      role: true,
      is_active: true,
      created_at: true,
      student_profile: {
        select: {
          id: true,
          full_name: true,
          admission_no: true,
          roll_no: true,
          class: { select: { name: true, section: true } },
        },
      },
      children_links: {
        select: {
          student: {
            select: {
              id: true,
              full_name: true,
              admission_no: true,
              class: { select: { name: true, section: true } },
            },
          },
        },
      },
      pin_resets_target: {
        orderBy: { created_at: 'desc' },
        take: 1,
        select: {
          created_at: true,
          actor: { select: { login_code: true, full_name: true } },
        },
      },
    },
    orderBy: [{ role: 'asc' }, { login_code: 'asc' }],
    take: 200,
  });

  return NextResponse.json({
    accounts: users.map((u) => ({
      id: u.id,
      loginCode: u.login_code,
      fullName: u.full_name,
      phone: u.phone,
      role: u.role,
      isActive: u.is_active,
      linkedStudents:
        u.role === 'PARENT'
          ? u.children_links.map((l) => ({
              id: l.student.id,
              fullName: l.student.full_name,
              admissionNo: l.student.admission_no,
              classLabel: `${l.student.class.name} - ${l.student.class.section}`,
            }))
          : u.student_profile
          ? [
              {
                id: u.student_profile.id,
                fullName: u.student_profile.full_name,
                admissionNo: u.student_profile.admission_no,
                classLabel: `${u.student_profile.class.name} - ${u.student_profile.class.section}`,
              },
            ]
          : [],
      lastPinReset: u.pin_resets_target[0]
        ? {
            at: u.pin_resets_target[0].created_at,
            byCode: u.pin_resets_target[0].actor.login_code,
            byName: u.pin_resets_target[0].actor.full_name,
          }
        : null,
    })),
  });
}
