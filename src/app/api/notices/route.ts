import { NextRequest, NextResponse } from 'next/server';
import { getParentLinkedStudentIds, requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createNoticeSchema } from '@/lib/validation';

export async function GET() {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  let whereClause: Record<string, unknown> = { school_id: user.schoolId };

  if (user.role === 'TEACHER' || user.role === 'ADMIN_CLERK') {
    whereClause = {
      school_id: user.schoolId,
      OR: [
        { audience: 'ALL_SCHOOL' },
        { audience: 'STAFF_ONLY' },
        { audience: 'SPECIFIC_CLASS' },
        { target_user_id: user.userId },
      ],
    };
  } else if (user.role === 'STUDENT') {
    const profile = await prisma.student.findFirst({
      where: { school_id: user.schoolId, user_id: user.userId },
      select: { id: true, class_id: true },
    });
    whereClause = profile
      ? {
          school_id: user.schoolId,
          OR: [
            { audience: 'ALL_SCHOOL', target_class_id: null },
            { audience: 'SPECIFIC_CLASS', target_class_id: profile.class_id },
            { audience: 'SPECIFIC_STUDENT', target_student_id: profile.id },
          ],
        }
      : { school_id: user.schoolId, audience: 'ALL_SCHOOL' };
  } else if (user.role === 'PARENT') {
    const linkedIds = await getParentLinkedStudentIds(
      user.schoolId,
      user.userId
    );
    const children = linkedIds.length
      ? await prisma.student.findMany({
          where: { school_id: user.schoolId, id: { in: linkedIds } },
          select: { id: true, class_id: true },
        })
      : [];
    const classIds = Array.from(new Set(children.map((c) => c.class_id)));
    const studentIds = children.map((c) => c.id);
    whereClause = {
      school_id: user.schoolId,
      OR: [
        { audience: 'ALL_SCHOOL', target_class_id: null },
        ...(classIds.length > 0
          ? [{ audience: 'SPECIFIC_CLASS', target_class_id: { in: classIds } }]
          : []),
        ...(studentIds.length > 0
          ? [
              {
                audience: 'SPECIFIC_STUDENT',
                target_student_id: { in: studentIds },
              },
            ]
          : []),
        { audience: 'SPECIFIC_PARENT', target_user_id: user.userId },
      ],
    };
  }

  const notices = await prisma.notice.findMany({
    where: whereClause,
    include: {
      target_class: { select: { id: true, name: true, section: true } },
      target_student: { select: { id: true, full_name: true, admission_no: true } },
      target_user: { select: { id: true, full_name: true, login_code: true } },
    },
    orderBy: { published_at: 'desc' },
  });

  return NextResponse.json({ notices });
}

export async function POST(req: NextRequest) {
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

  const priority = parsed.data.priority ?? 'INFO';
  const audience =
    parsed.data.audience ??
    (parsed.data.targetClassId ? 'SPECIFIC_CLASS' : 'ALL_SCHOOL');

  // ADMIN_CLERK restrictions per v2.0 spec
  if (user.role === 'ADMIN_CLERK') {
    if (
      parsed.data.category === 'EXECUTIVE' ||
      priority === 'URGENT' ||
      audience === 'STAFF_ONLY' ||
      audience === 'SPECIFIC_STUDENT' ||
      audience === 'SPECIFIC_PARENT'
    ) {
      return NextResponse.json(
        {
          error:
            'Forbidden: Only the School Owner can post URGENT, EXECUTIVE, STAFF_ONLY, or individual notices.',
        },
        { status: 403 }
      );
    }
  }

  const category =
    user.role === 'ADMIN_CLERK'
      ? 'ROUTINE'
      : parsed.data.category ?? (priority === 'URGENT' ? 'EXECUTIVE' : 'ROUTINE');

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

  if (parsed.data.targetStudentId) {
    const st = await prisma.student.findFirst({
      where: { id: parsed.data.targetStudentId, school_id: user.schoolId },
      select: { id: true },
    });
    if (!st) {
      return NextResponse.json(
        { error: 'Target student not found' },
        { status: 404 }
      );
    }
  }

  if (parsed.data.targetUserId) {
    const targetUser = await prisma.user.findFirst({
      where: { id: parsed.data.targetUserId, school_id: user.schoolId },
      select: { id: true },
    });
    if (!targetUser) {
      return NextResponse.json(
        { error: 'Target user not found' },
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
      priority,
      audience,
      target_class_id:
        audience === 'SPECIFIC_CLASS' ? parsed.data.targetClassId ?? null : null,
      target_student_id:
        audience === 'SPECIFIC_STUDENT'
          ? parsed.data.targetStudentId ?? null
          : null,
      target_user_id:
        audience === 'SPECIFIC_PARENT' ? parsed.data.targetUserId ?? null : null,
      created_by: user.userId,
    },
  });

  return NextResponse.json({ notice }, { status: 201 });
}
