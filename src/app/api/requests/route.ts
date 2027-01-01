import { NextRequest, NextResponse } from 'next/server';
import { RequestCategory, RequestStatus } from '@prisma/client';
import { getParentLinkedStudentIds, requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createRequestSchema } from '@/lib/validation';

const VALID_CATEGORIES = new Set<string>([
  'LEAVE',
  'COMPLAINT',
  'SUGGESTION',
  'DOCUMENT_REQUEST',
  'OTHER',
]);

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const school = await prisma.school.findUnique({
    where: { id: user.schoolId },
    select: { enable_ticketing: true },
  });
  if (!school) {
    return NextResponse.json({ error: 'School not found' }, { status: 404 });
  }

  const isOwner =
    user.role === 'SCHOOL_OWNER' || user.role === 'SUPER_ADMIN';

  const { searchParams } = new URL(req.url);
  const statusParam = searchParams.get('status')?.trim().toUpperCase() ?? '';
  const roleParam = searchParams.get('role')?.trim().toUpperCase() ?? '';
  const categoryParam = searchParams.get('category')?.trim().toUpperCase() ?? '';

  const baseWhere: Record<string, unknown> = {
    school_id: user.schoolId,
    ...(isOwner ? {} : { raised_by_id: user.userId }),
  };

  const categoryFilter = VALID_CATEGORIES.has(categoryParam)
    ? { category: categoryParam as RequestCategory }
    : {};

  const filteredWhere: Record<string, unknown> = {
    ...baseWhere,
    ...categoryFilter,
    ...(statusParam === 'OPEN' ||
    statusParam === 'IN_REVIEW' ||
    statusParam === 'RESOLVED'
      ? { status: statusParam as RequestStatus }
      : {}),
    ...(isOwner &&
    (roleParam === 'PARENT' ||
      roleParam === 'TEACHER' ||
      roleParam === 'STUDENT' ||
      roleParam === 'ADMIN_CLERK')
      ? { raised_by_role: roleParam }
      : {}),
  };

  const [
    requests,
    openCount,
    inReviewCount,
    resolvedCount,
    pendingApprovalsCount,
  ] = await Promise.all([
    prisma.schoolRequest.findMany({
      where: filteredWhere,
      include: {
        raised_by: { select: { id: true, full_name: true, login_code: true, role: true } },
        student: {
          select: {
            id: true,
            full_name: true,
            admission_no: true,
            class: { select: { name: true, section: true } },
          },
        },
        resolver: { select: { full_name: true } },
      },
      orderBy: { created_at: 'desc' },
      take: 100,
    }),
    prisma.schoolRequest.count({
      where: { ...baseWhere, ...categoryFilter, status: 'OPEN' },
    }),
    prisma.schoolRequest.count({
      where: { ...baseWhere, ...categoryFilter, status: 'IN_REVIEW' },
    }),
    prisma.schoolRequest.count({
      where: { ...baseWhere, ...categoryFilter, status: 'RESOLVED' },
    }),
    isOwner
      ? prisma.exam.count({
          where: { school_id: user.schoolId, is_published: false },
        })
      : Promise.resolve(0),
  ]);

  return NextResponse.json({
    enabled: school.enable_ticketing,
    pendingApprovalsCount,
    counts: {
      OPEN: openCount,
      IN_REVIEW: inReviewCount,
      RESOLVED: resolvedCount,
    },
    requests: requests.map((r) => ({
      id: r.id,
      category: r.category,
      subject: r.subject,
      description: r.description,
      status: r.status,
      replyNote: r.reply_note,
      raisedByRole: r.raised_by_role,
      raisedBy: r.raised_by,
      student: r.student
        ? {
            id: r.student.id,
            fullName: r.student.full_name,
            admissionNo: r.student.admission_no,
            classLabel: `${r.student.class.name} - ${r.student.class.section}`,
          }
        : null,
      resolvedByName: r.resolver?.full_name ?? null,
      resolvedAt: r.resolved_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'TEACHER',
    'STUDENT',
    'PARENT',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  const school = await prisma.school.findUnique({
    where: { id: user.schoolId },
    select: { enable_ticketing: true },
  });
  if (!school?.enable_ticketing) {
    return NextResponse.json(
      { error: 'Requests / Ticketing module is not enabled for this school.' },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = createRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid request payload' },
      { status: 400 }
    );
  }

  let linkedStudentId: string | null = parsed.data.studentId ?? null;
  if (user.role === 'STUDENT') {
    const profile = await prisma.student.findFirst({
      where: { school_id: user.schoolId, user_id: user.userId },
      select: { id: true },
    });
    linkedStudentId = profile?.id ?? null;
  } else if (user.role === 'PARENT') {
    const linkedIds = await getParentLinkedStudentIds(
      user.schoolId,
      user.userId
    );
    if (linkedStudentId && !linkedIds.includes(linkedStudentId)) {
      return NextResponse.json(
        { error: 'Forbidden: Student is not linked to this parent.' },
        { status: 403 }
      );
    }
    if (!linkedStudentId && linkedIds.length > 0) {
      linkedStudentId = linkedIds[0];
    }
  } else if (linkedStudentId) {
    const exists = await prisma.student.findFirst({
      where: { id: linkedStudentId, school_id: user.schoolId },
      select: { id: true },
    });
    if (!exists) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }
  }

  const created = await prisma.schoolRequest.create({
    data: {
      school_id: user.schoolId,
      raised_by_id: user.userId,
      raised_by_role: user.role,
      student_id: linkedStudentId,
      category: parsed.data.category,
      subject: parsed.data.subject,
      description: parsed.data.description,
      status: RequestStatus.OPEN,
    },
  });

  return NextResponse.json({ request: created }, { status: 201 });
}
