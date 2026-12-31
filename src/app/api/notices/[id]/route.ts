import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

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
