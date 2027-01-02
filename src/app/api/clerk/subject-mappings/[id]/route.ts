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
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid mapping id' }, { status: 400 });
  }

  const existing = await prisma.subjectTeacherMapping.findFirst({
    where: { id, school_id: user.schoolId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: 'Mapping not found' }, { status: 404 });
  }

  await prisma.subjectTeacherMapping.delete({ where: { id: existing.id } });

  return NextResponse.json({ ok: true });
}
