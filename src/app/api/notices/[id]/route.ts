import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { updateNoticeSchema } from '@/lib/validation';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid notice id' }, { status: 400 });
  }

  const body = await req.json();
  const parsed = updateNoticeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid notice update' },
      { status: 400 }
    );
  }

  const existing = await prisma.notice.findFirst({
    where: { id, school_id: user.schoolId },
  });
  if (!existing) {
    return NextResponse.json({ error: 'Notice not found' }, { status: 404 });
  }

  const nextAudience = parsed.data.audience ?? existing.audience;
  const nextPriority = parsed.data.priority ?? existing.priority;

  if (parsed.data.targetClassId) {
    const cls = await prisma.class.findFirst({
      where: { id: parsed.data.targetClassId, school_id: user.schoolId },
      select: { id: true },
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

  const targetClassId =
    nextAudience === 'SPECIFIC_CLASS'
      ? parsed.data.targetClassId ?? existing.target_class_id
      : null;
  const targetStudentId =
    nextAudience === 'SPECIFIC_STUDENT'
      ? parsed.data.targetStudentId ?? existing.target_student_id
      : null;
  const targetUserId =
    nextAudience === 'SPECIFIC_PARENT'
      ? parsed.data.targetUserId ?? existing.target_user_id
      : null;

  const updated = await prisma.notice.update({
    where: { id: existing.id },
    data: {
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.body !== undefined ? { body: parsed.data.body } : {}),
      priority: nextPriority,
      audience: nextAudience,
      category: nextPriority === 'URGENT' ? 'EXECUTIVE' : existing.category,
      target_class_id: targetClassId,
      target_student_id: targetStudentId,
      target_user_id: targetUserId,
      updated_at: new Date(),
    },
    include: {
      target_class: { select: { id: true, name: true, section: true } },
      target_student: { select: { id: true, full_name: true, admission_no: true } },
      target_user: { select: { id: true, full_name: true, login_code: true } },
    },
  });

  return NextResponse.json({ notice: updated });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
  ]);
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid notice id' }, { status: 400 });
  }

  const notice = await prisma.notice.findFirst({
    where: { id, school_id: user.schoolId },
    select: { id: true },
  });

  if (!notice) {
    return NextResponse.json({ error: 'Notice not found' }, { status: 404 });
  }

  await prisma.notice.delete({
    where: { id: notice.id },
  });

  return NextResponse.json({ deleted: true, id: notice.id });
}
