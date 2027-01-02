import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getTodayIstDate } from '@/lib/academicYear';
import {
  getActiveHomeroomClassIds,
  getTeacherAccessibleClassIds,
  getTeacherMappedSubjects,
} from '@/lib/teacherAcl';

export async function GET() {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
    'TEACHER',
  ]);
  if (errorResponse) return errorResponse;

  const todayIst = getTodayIstDate();

  let allowedClassIds: string[] | null = null;
  const homeroomMap = new Map<string, { isActing: boolean; actingUntil: string | null }>();
  const editableSubjectsByClass = new Map<string, string[]>();

  if (user.role === 'TEACHER') {
    const { isUserSuspendedOnDate } = await import('@/lib/discipline');
    const [accessible, homerooms, mappings, permSeat, dbTeacher] = await Promise.all([
      getTeacherAccessibleClassIds(user.schoolId, user.userId, todayIst),
      getActiveHomeroomClassIds(user.schoolId, user.userId, todayIst),
      getTeacherMappedSubjects(user.schoolId, user.userId),
      prisma.classTeacherAssignment.findFirst({
        where: {
          school_id: user.schoolId,
          teacher_id: user.userId,
          type: 'PERMANENT',
          is_active: true,
        },
        select: { class_id: true },
      }),
      prisma.user.findUnique({
        where: { id: user.userId },
        select: {
          is_active: true,
          is_permanently_dismissed: true,
          suspended_from: true,
          suspended_to: true,
          suspension_reason: true,
        },
      }),
    ]);
    allowedClassIds = accessible;
    for (const h of homerooms) {
      homeroomMap.set(h.classId, {
        isActing: h.isActing,
        actingUntil: h.actingUntil,
      });
    }
    // Keep permanent homeroom visible ONLY when suspended so /attendance renders the suspension lock banner
    if (
      permSeat &&
      !homeroomMap.has(permSeat.class_id) &&
      dbTeacher &&
      isUserSuspendedOnDate(dbTeacher, todayIst)
    ) {
      homeroomMap.set(permSeat.class_id, {
        isActing: false,
        actingUntil: null,
      });
      if (!allowedClassIds.includes(permSeat.class_id)) {
        allowedClassIds = [...allowedClassIds, permSeat.class_id];
      }
    }
    for (const m of mappings) {
      const list = editableSubjectsByClass.get(m.classId) ?? [];
      list.push(m.subjectId);
      editableSubjectsByClass.set(m.classId, list);
    }
  }

  const classes = await prisma.class.findMany({
    where: {
      school_id: user.schoolId,
      ...(allowedClassIds ? { id: { in: allowedClassIds } } : {}),
    },
    include: {
      subjects: {
        orderBy: { name: 'asc' },
      },
      _count: {
        select: { students: true },
      },
    },
    orderBy: [{ name: 'asc' }, { section: 'asc' }],
  });

  return NextResponse.json({
    classes: classes.map((cls) => {
      const homeroom = homeroomMap.get(cls.id) ?? null;
      return {
        ...cls,
        isHomeroom: user.role !== 'TEACHER' || homeroom !== null,
        isActing: homeroom?.isActing ?? false,
        actingUntil: homeroom?.actingUntil ?? null,
        editableSubjectIds:
          user.role === 'TEACHER'
            ? editableSubjectsByClass.get(cls.id) ?? []
            : cls.subjects.map((s) => s.id),
      };
    }),
  });
}
