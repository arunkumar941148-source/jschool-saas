import { NextRequest, NextResponse } from 'next/server';
import { getParentLinkedStudentIds, requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  canUserViewPraise,
  invalidatePraiseCaches,
  isVisibilityAllowedForRecipient,
} from '@/lib/praise';
import { updatePraiseSchema } from '@/lib/validation';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid praise id' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = updatePraiseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid praise update' },
      { status: 400 }
    );
  }

  const existing = await prisma.praise.findFirst({
    where: { id, school_id: user.schoolId },
    select: {
      id: true,
      school_id: true,
      recipient_type: true,
      visibility: true,
      student_id: true,
      user_id: true,
      revoked_at: true,
    },
  });

  if (!existing) {
    return NextResponse.json({ error: 'Praise not found' }, { status: 404 });
  }

  // Lightweight Acknowledge/Clap action — allowed for any authorized viewer
  if (
    parsed.data.action === 'CLAP' &&
    parsed.data.visibility === undefined &&
    parsed.data.revoked === undefined
  ) {
    let studentProfileId: string | null = null;
    let linkedStudentIds: string[] = [];
    if (user.role === 'STUDENT') {
      const profile = await prisma.student.findFirst({
        where: { school_id: user.schoolId, user_id: user.userId },
        select: { id: true },
      });
      studentProfileId = profile?.id ?? null;
    } else if (user.role === 'PARENT') {
      linkedStudentIds = await getParentLinkedStudentIds(
        user.schoolId,
        user.userId
      );
    }

    const canSee = canUserViewPraise(existing, {
      role: user.role,
      schoolId: user.schoolId,
      userId: user.userId,
      studentId: studentProfileId,
      linkedStudentIds,
    });
    if (!canSee || existing.revoked_at !== null) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const updated = await prisma.praise.update({
      where: { id: existing.id },
      data: { clap_count: { increment: 1 } },
      select: { id: true, clap_count: true },
    });
    await invalidatePraiseCaches(user.schoolId);
    return NextResponse.json({
      praise: { id: updated.id, clapCount: updated.clap_count },
    });
  }

  // Visibility changes and soft-revocation are strictly SCHOOL_OWNER / SUPER_ADMIN only
  if (user.role !== 'SCHOOL_OWNER' && user.role !== 'SUPER_ADMIN') {
    return NextResponse.json(
      { error: 'Forbidden: Only School Owner can modify or revoke praise.' },
      { status: 403 }
    );
  }

  if (
    parsed.data.visibility !== undefined &&
    !isVisibilityAllowedForRecipient(
      existing.recipient_type,
      parsed.data.visibility
    )
  ) {
    return NextResponse.json(
      {
        error: `Visibility "${parsed.data.visibility}" is not allowed for ${existing.recipient_type} praise.`,
      },
      { status: 400 }
    );
  }

  const updated = await prisma.praise.update({
    where: { id: existing.id },
    data: {
      ...(parsed.data.visibility !== undefined
        ? { visibility: parsed.data.visibility }
        : {}),
      ...(parsed.data.revoked !== undefined
        ? { revoked_at: parsed.data.revoked ? new Date() : null }
        : {}),
    },
    select: {
      id: true,
      recipient_type: true,
      visibility: true,
      revoked_at: true,
      clap_count: true,
      title: true,
      message: true,
    },
  });

  await invalidatePraiseCaches(user.schoolId);

  return NextResponse.json({
    praise: {
      id: updated.id,
      recipientType: updated.recipient_type,
      visibility: updated.visibility,
      revokedAt: updated.revoked_at,
      clapCount: updated.clap_count,
      title: updated.title,
      message: updated.message,
    },
  });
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
    return NextResponse.json({ error: 'Invalid praise id' }, { status: 400 });
  }

  const existing = await prisma.praise.findFirst({
    where: { id, school_id: user.schoolId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: 'Praise not found' }, { status: 404 });
  }

  await prisma.praise.delete({ where: { id: existing.id } });
  await invalidatePraiseCaches(user.schoolId);

  return NextResponse.json({ deleted: true, id: existing.id });
}
