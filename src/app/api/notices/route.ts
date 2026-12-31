import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createNoticeSchema } from '@/lib/validation';

export async function GET() {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const notices = await prisma.notice.findMany({
    where: { school_id: user.schoolId },
    include: {
      target_class: { select: { id: true, name: true, section: true } },
    },
    orderBy: { published_at: 'desc' },
  });

  return NextResponse.json({ notices });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
    'TEACHER',
    'SUPER_ADMIN',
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
      target_class_id: parsed.data.targetClassId ?? null,
    },
  });

  return NextResponse.json({ notice }, { status: 201 });
}
