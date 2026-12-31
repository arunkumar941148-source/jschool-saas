import { NextRequest, NextResponse } from 'next/server';
import { RequestStatus } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { updateRequestSchema } from '@/lib/validation';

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
    return NextResponse.json({ error: 'Invalid request id' }, { status: 400 });
  }

  const body = await req.json();
  const parsed = updateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid request update' },
      { status: 400 }
    );
  }

  const existing = await prisma.schoolRequest.findFirst({
    where: { id, school_id: user.schoolId },
    select: { id: true, status: true },
  });
  if (!existing) {
    return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  }

  const nextStatus = parsed.data.status
    ? (parsed.data.status as RequestStatus)
    : existing.status;

  const updated = await prisma.schoolRequest.update({
    where: { id: existing.id },
    data: {
      status: nextStatus,
      ...(parsed.data.replyNote !== undefined
        ? { reply_note: parsed.data.replyNote?.trim() || null }
        : {}),
      ...(nextStatus === RequestStatus.RESOLVED
        ? { resolved_by: user.userId, resolved_at: new Date() }
        : { resolved_by: null, resolved_at: null }),
    },
  });

  return NextResponse.json({ request: updated });
}
