import { NextRequest, NextResponse } from 'next/server';
import { getParentLinkedStudentIds, requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createNoticeSchema } from '@/lib/validation';

export async function GET() {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  let classFilter: { OR?: Array<{ target_class_id: string | null } | { target_class_id: { in: string[] } }> } = {};

  if (user.role === 'STUDENT') {
    const profile = await prisma.student.findFirst({
      where: { school_id: user.schoolId, user_id: user.userId },
      select: { class_id: true },
    });
    classFilter = profile
      ? { OR: [{ target_class_id: null }, { target_class_id: profile.class_id }] }
      : { OR: [{ target_class_id: null }] };
  } else if (user.role === 'PARENT') {
    const linkedIds = await getParentLinkedStudentIds(user.schoolId, user.userId);
    const children = linkedIds.length
      ? await prisma.student.findMany({
          where: { school_id: user.schoolId, id: { in: linkedIds } },
          select: { class_id: true },
        })
      : [];
    const classIds = Array.from(new Set(children.map((c) => c.class_id)));
    classFilter = classIds.length
      ? { OR: [{ target_class_id: null }, { target_class_id: { in: classIds } }] }
      : { OR: [{ target_class_id: null }] };
  }

  const notices = await prisma.notice.findMany({
    where: {
      school_id: user.schoolId,
      ...classFilter,
    },
    include: {
      target_class: { select: { id: true, name: true, section: true } },
    },
    orderBy: { published_at: 'desc' },
  });

  return NextResponse.json({ notices });
}

export async function POST(req: NextRequest) {
  // TEACHER, PARENT, STUDENT are View Only -> 403
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  const body = await req.json();
  const parsed = createNoticeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid notice payload' },
      { status: 400 }
    );
  }

  // ADMIN_CLERK may only create ROUTINE notices
  if (user.role === 'ADMIN_CLERK' && parsed.data.category === 'EXECUTIVE') {
    return NextResponse.json(
      { error: 'Forbidden: Clerks may only post ROUTINE notices.' },
      { status: 403 }
    );
  }

  const category =
    user.role === 'ADMIN_CLERK'
      ? 'ROUTINE'
      : parsed.data.category ?? 'ROUTINE';

  if (parsed.data.targetClassId) {
    const cls = await prisma.class.findFirst({
      where: { id: parsed.data.targetClassId, school_id: user.schoolId },
    });
    if (!cls) {
      return NextResponse.json(
        { error: 'Target class not found' },
        { status: 404 }
      );
    }
  }

  const notice = await prisma.notice.create({
    data: {
      school_id: user.schoolId,
      title: parsed.data.title,
      body: parsed.data.body,
      category,
      target_class_id: parsed.data.targetClassId ?? null,
      created_by: user.userId,
    },
  });

  return NextResponse.json({ notice }, { status: 201 });
}
