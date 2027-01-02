import { NextRequest, NextResponse } from 'next/server';
import { getParentLinkedStudentIds, requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { redis } from '@/lib/redis';
import {
  buildPraiseAclWhere,
  buildPraiseCacheKey,
  getDefaultVisibilityForRecipient,
  getSecondsUntilNextISTMidnight,
  invalidatePraiseCaches,
  isVisibilityAllowedForRecipient,
  type PraiseVisibilityValue,
} from '@/lib/praise';
import { createPraiseSchema, praiseVisibilityEnum } from '@/lib/validation';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const studentIdParam = searchParams.get('studentId');
  const userIdParam = searchParams.get('userId');
  const scopeParam =
    searchParams.get('scope')?.trim().toLowerCase() === 'today'
      ? 'today'
      : 'all';
  const visibilityParam = searchParams.get('visibility')?.trim().toUpperCase();

  let visibilityFilter: PraiseVisibilityValue | null = null;
  if (visibilityParam && visibilityParam !== 'ALL') {
    const parsedVis = praiseVisibilityEnum.safeParse(visibilityParam);
    if (!parsedVis.success) {
      return NextResponse.json(
        { error: 'Invalid visibility filter' },
        { status: 400 }
      );
    }
    visibilityFilter = parsedVis.data;
  }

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
    if (studentIdParam && !linkedStudentIds.includes(studentIdParam)) {
      return NextResponse.json(
        { error: 'Forbidden: Student is not linked to this parent.' },
        { status: 403 }
      );
    }
  }

  const bucket = scopeParam === 'today' ? 'today' : visibilityFilter ?? 'ALL';
  const roleScope = [
    user.role,
    user.userId,
    studentIdParam ?? '-',
    userIdParam ?? '-',
  ].join(':');
  const cacheKey = buildPraiseCacheKey(user.schoolId, bucket, roleScope);

  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
    if (redis.status === 'ready') {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return NextResponse.json(JSON.parse(cached));
      }
    }
  } catch {
    // Non-blocking fallback to DB
  }

  const where = buildPraiseAclWhere({
    role: user.role,
    schoolId: user.schoolId,
    userId: user.userId,
    studentId: studentProfileId,
    linkedStudentIds,
    scope: scopeParam,
    visibilityFilter,
    recipientStudentId: studentIdParam,
    recipientUserId: userIdParam,
  });

  if (!where) {
    return NextResponse.json({ praises: [] });
  }

  const praises = await prisma.praise.findMany({
    where,
    include: {
      student: {
        select: {
          id: true,
          full_name: true,
          admission_no: true,
          class: { select: { name: true, section: true } },
        },
      },
      user: { select: { id: true, full_name: true, login_code: true, role: true } },
      author: { select: { full_name: true, login_code: true } },
    },
    orderBy: { created_at: 'desc' },
    take: scopeParam === 'today' ? 20 : 50,
  });

  const payload = {
    praises: praises.map((p) => ({
      id: p.id,
      recipientType: p.recipient_type,
      visibility: p.visibility,
      title: p.title,
      message: p.message,
      clapCount: p.clap_count,
      revokedAt: p.revoked_at,
      createdAt: p.created_at,
      givenByName: p.author.full_name,
      student: p.student
        ? {
            id: p.student.id,
            full_name: p.student.full_name,
            admission_no: p.student.admission_no,
            classLabel: `${p.student.class.name} - ${p.student.class.section}`,
          }
        : null,
      teacher: p.user
        ? {
            id: p.user.id,
            full_name: p.user.full_name,
            login_code: p.user.login_code,
            role: p.user.role,
          }
        : null,
    })),
  };

  try {
    if (redis.status === 'ready') {
      const ttlSeconds =
        scopeParam === 'today' ? getSecondsUntilNextISTMidnight() : 60;
      await redis.set(cacheKey, JSON.stringify(payload), 'EX', ttlSeconds);
    }
  } catch {
    // Non-blocking
  }

  return NextResponse.json(payload);
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'TEACHER',
  ]);
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = createPraiseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid praise payload' },
      { status: 400 }
    );
  }

  const { recipientType, studentId, userId, title, message } = parsed.data;

  // Teachers (both Class Teacher and Subject Teacher) may praise students ONLY
  if (user.role === 'TEACHER' && recipientType !== 'STUDENT') {
    return NextResponse.json(
      { error: 'Forbidden: Teachers can only send praise to students.' },
      { status: 403 }
    );
  }

  const visibility =
    parsed.data.visibility ?? getDefaultVisibilityForRecipient(recipientType);

  if (!isVisibilityAllowedForRecipient(recipientType, visibility)) {
    return NextResponse.json(
      {
        error: `Visibility "${visibility}" is not allowed for ${recipientType} praise.`,
      },
      { status: 400 }
    );
  }

  if (recipientType === 'STUDENT') {
    const exists = await prisma.student.findFirst({
      where: { id: studentId!, school_id: user.schoolId },
      select: { id: true, class_id: true },
    });
    if (!exists) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }
    if (user.role === 'TEACHER') {
      const { getTodayIstDate } = await import('@/lib/academicYear');
      const { getTeacherAccessibleClassIds } = await import('@/lib/teacherAcl');
      const accessible = await getTeacherAccessibleClassIds(
        user.schoolId,
        user.userId,
        getTodayIstDate()
      );
      if (!accessible.includes(exists.class_id)) {
        return NextResponse.json(
          {
            error:
              'Forbidden: You can only send praise to students in classes you teach.',
          },
          { status: 403 }
        );
      }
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
      visibility,
      title,
      message,
      given_by: user.userId,
    },
  });

  await invalidatePraiseCaches(user.schoolId);

  return NextResponse.json({ praise }, { status: 201 });
}
