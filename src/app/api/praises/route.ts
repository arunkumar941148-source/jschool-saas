import { NextRequest, NextResponse } from 'next/server';
import { getParentLinkedStudentIds, requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createPraiseSchema } from '@/lib/validation';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const studentId = searchParams.get('studentId');
  const userId = searchParams.get('userId');

  const isOwner =
    user.role === 'SCHOOL_OWNER' || user.role === 'SUPER_ADMIN';

  let where: {
    school_id: string;
    student_id?: string | { in: string[] };
    user_id?: string;
    recipient_type?: 'STUDENT' | 'TEACHER';
  } = { school_id: user.schoolId };

  if (isOwner || user.role === 'ADMIN_CLERK') {
    if (studentId) where.student_id = studentId;
    if (userId) where.user_id = userId;
  } else if (user.role === 'TEACHER') {
    where = {
      school_id: user.schoolId,
      recipient_type: 'TEACHER',
      user_id: user.userId,
    };
  } else if (user.role === 'STUDENT') {
    const profile = await prisma.student.findFirst({
      where: { school_id: user.schoolId, user_id: user.userId },
      select: { id: true },
    });
    if (!profile) return NextResponse.json({ praises: [] });
    where = {
      school_id: user.schoolId,
      recipient_type: 'STUDENT',
      student_id: profile.id,
    };
  } else if (user.role === 'PARENT') {
    const linkedIds = await getParentLinkedStudentIds(
      user.schoolId,
      user.userId
    );
    if (linkedIds.length === 0) return NextResponse.json({ praises: [] });
    if (studentId && !linkedIds.includes(studentId)) {
      return NextResponse.json(
        { error: 'Forbidden: Student is not linked to this parent.' },
        { status: 403 }
      );
    }
    where = {
      school_id: user.schoolId,
      recipient_type: 'STUDENT',
      student_id: studentId ?? { in: linkedIds },
    };
  }

  const praises = await prisma.praise.findMany({
    where,
    include: {
      student: { select: { id: true, full_name: true, admission_no: true } },
      user: { select: { id: true, full_name: true, login_code: true } },
      author: { select: { full_name: true, login_code: true } },
    },
    orderBy: { created_at: 'desc' },
    take: 50,
  });

  return NextResponse.json({
    praises: praises.map((p) => ({
      id: p.id,
      recipientType: p.recipient_type,
      title: p.title,
      message: p.message,
      createdAt: p.created_at,
      givenByName: p.author.full_name,
      student: p.student,
      teacher: p.user,
    })),
  });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const body = await req.json();
  const parsed = createPraiseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid praise payload' },
      { status: 400 }
    );
  }

  const { recipientType, studentId, userId, title, message } = parsed.data;

  if (recipientType === 'STUDENT') {
    const exists = await prisma.student.findFirst({
      where: { id: studentId!, school_id: user.schoolId },
      select: { id: true },
    });
    if (!exists) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }
  } else {
    const exists = await prisma.user.findFirst({
      where: {
        id: userId!,
        school_id: user.schoolId,
        role: { in: ['TEACHER', 'ADMIN_CLERK'] },
      },
      select: { id: true },
    });
    if (!exists) {
      return NextResponse.json(
        { error: 'Teacher/staff user not found' },
        { status: 404 }
      );
    }
  }

  const praise = await prisma.praise.create({
    data: {
      school_id: user.schoolId,
      recipient_type: recipientType,
      student_id: recipientType === 'STUDENT' ? studentId! : null,
      user_id: recipientType === 'TEACHER' ? userId! : null,
      title,
      message,
      given_by: user.userId,
    },
  });

  return NextResponse.json({ praise }, { status: 201 });
}
