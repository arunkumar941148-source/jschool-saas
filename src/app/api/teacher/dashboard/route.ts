import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  getAcademicYearDateRange,
  getTodayIstDate,
  getTodayIstIsoDate,
  isValidIsoDate,
  parseUtcDateOnly,
} from '@/lib/academicYear';
import { calculateAttendancePercentage } from '@/lib/calculations';
import { isStudentRusticatedOnDate, isUserSuspendedOnDate } from '@/lib/discipline';
import {
  getTeacherActiveHomeroom,
  getTeacherMappedSubjects,
} from '@/lib/teacherAcl';
import { buildPraiseAclWhere } from '@/lib/praise';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(['TEACHER']);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const dateParam = searchParams.get('date');
  const todayIso = getTodayIstIsoDate();
  const targetDateStr =
    dateParam && isValidIsoDate(dateParam) ? dateParam : todayIso;
  const targetDate = parseUtcDateOnly(targetDateStr);
  const todayIst = getTodayIstDate();

  const [school, dbTeacher, homeroom, mappedSubjects, exams, notices] =
    await Promise.all([
      prisma.school.findUnique({
        where: { id: user.schoolId },
        select: { id: true, name: true, code: true, academic_year: true },
      }),
      prisma.user.findUnique({
        where: { id: user.userId },
        select: {
          id: true,
          full_name: true,
          login_code: true,
          is_active: true,
          is_permanently_dismissed: true,
          suspended_from: true,
          suspended_to: true,
          suspension_reason: true,
        },
      }),
      getTeacherActiveHomeroom(user.schoolId, user.userId, targetDate),
      getTeacherMappedSubjects(user.schoolId, user.userId),
      prisma.exam.findMany({
        where: { school_id: user.schoolId },
        orderBy: [{ is_published: 'asc' }, { created_at: 'desc' }],
        take: 10,
      }),
      prisma.notice.findMany({
        where: {
          school_id: user.schoolId,
          OR: [
            { audience: 'ALL_SCHOOL' },
            { audience: 'STAFF_ONLY' },
            { audience: 'SPECIFIC_CLASS' },
            { target_user_id: user.userId },
          ],
        },
        orderBy: { published_at: 'desc' },
        take: 5,
        select: {
          id: true,
          title: true,
          body: true,
          priority: true,
          audience: true,
          published_at: true,
          updated_at: true,
        },
      }),
    ]);

  if (!school || !dbTeacher) {
    return NextResponse.json({ error: 'Account not found' }, { status: 404 });
  }

  const activeExam = exams.find((e) => !e.is_published) ?? exams[0] ?? null;
  const teacherSuspended = isUserSuspendedOnDate(dbTeacher, targetDate);

  // Praise visible to this teacher today (Asia/Kolkata boundary)
  const praiseWhere = buildPraiseAclWhere({
    role: 'TEACHER',
    schoolId: user.schoolId,
    userId: user.userId,
    scope: 'today',
  });
  const todayPraises = praiseWhere
    ? await prisma.praise.findMany({
        where: praiseWhere,
        include: {
          student: { select: { id: true, full_name: true, admission_no: true } },
          user: { select: { id: true, full_name: true, login_code: true } },
          author: { select: { full_name: true } },
        },
        orderBy: { created_at: 'desc' },
        take: 10,
      })
    : [];

  // Homeroom details (attendance + student roster with YTD)
  let homeroomPayload: {
    classId: string;
    className: string;
    section: string;
    label: string;
    isActing: boolean;
    actingFrom: string | null;
    actingUntil: string | null;
    studentCount: number;
    todayAttendance: {
      date: string;
      isMarked: boolean;
      present: number;
      absent: number;
      leave: number;
      rusticated: number;
    };
    students: Array<{
      id: string;
      rollNo: number;
      admissionNo: string;
      fullName: string;
      ytdPercentage: number;
      isRusticated: boolean;
      rusticationReason: string | null;
      status: 'PRESENT' | 'ABSENT' | 'LEAVE';
    }>;
  } | null = null;

  if (homeroom) {
    const { startDate, endDate } = getAcademicYearDateRange(school.academic_year);
    const [students, ytdRows, todayRows] = await Promise.all([
      prisma.student.findMany({
        where: {
          school_id: user.schoolId,
          class_id: homeroom.classId,
          is_active: true,
        },
        orderBy: { roll_no: 'asc' },
        select: {
          id: true,
          roll_no: true,
          admission_no: true,
          full_name: true,
          is_permanently_rusticated: true,
          rusticated_from: true,
          rusticated_to: true,
          rustication_reason: true,
        },
      }),
      prisma.attendance.findMany({
        where: {
          school_id: user.schoolId,
          class_id: homeroom.classId,
          date: { gte: startDate, lte: endDate },
        },
        select: { student_id: true, status: true },
      }),
      prisma.attendance.findMany({
        where: {
          school_id: user.schoolId,
          class_id: homeroom.classId,
          date: targetDate,
        },
        select: { student_id: true, status: true },
      }),
    ]);

    const ytdMap = new Map<string, { present: number; total: number }>();
    for (const row of ytdRows) {
      const cur = ytdMap.get(row.student_id) ?? { present: 0, total: 0 };
      cur.total += 1;
      if (row.status === 'PRESENT') cur.present += 1;
      ytdMap.set(row.student_id, cur);
    }
    const todayMap = new Map(todayRows.map((r) => [r.student_id, r.status]));

    let present = 0;
    let absent = 0;
    let leave = 0;
    let rusticated = 0;

    const studentRows = students.map((s) => {
      const isRusticated = isStudentRusticatedOnDate(s, targetDate);
      const status = (todayMap.get(s.id) ?? 'PRESENT') as
        | 'PRESENT'
        | 'ABSENT'
        | 'LEAVE';
      if (isRusticated) rusticated += 1;
      else if (status === 'ABSENT') absent += 1;
      else if (status === 'LEAVE') leave += 1;
      else present += 1;

      const ytd = ytdMap.get(s.id) ?? { present: 0, total: 0 };
      return {
        id: s.id,
        rollNo: s.roll_no,
        admissionNo: s.admission_no,
        fullName: s.full_name,
        ytdPercentage: calculateAttendancePercentage(ytd.present, ytd.total),
        isRusticated,
        rusticationReason: s.rustication_reason,
        status,
      };
    });

    homeroomPayload = {
      classId: homeroom.classId,
      className: homeroom.className,
      section: homeroom.section,
      label: `${homeroom.className} - ${homeroom.section}`,
      isActing: homeroom.isActing,
      actingFrom: homeroom.actingFrom,
      actingUntil: homeroom.actingUntil,
      studentCount: students.length,
      todayAttendance: {
        date: targetDateStr,
        isMarked: todayRows.length > 0,
        present,
        absent,
        leave,
        rusticated,
      },
      students: studentRows,
    };
  }

  // Mapped subject progress for active exam
  const mappedClassIds = Array.from(new Set(mappedSubjects.map((m) => m.classId)));
  const [studentCountsByClass, markCountsByPair] = await Promise.all([
    mappedClassIds.length
      ? prisma.student.groupBy({
          by: ['class_id'],
          where: {
            school_id: user.schoolId,
            class_id: { in: mappedClassIds },
            is_active: true,
          },
          _count: { id: true },
        })
      : Promise.resolve([]),
    activeExam && mappedSubjects.length
      ? prisma.mark.groupBy({
          by: ['subject_id'],
          where: {
            school_id: user.schoolId,
            exam_id: activeExam.id,
            subject_id: { in: mappedSubjects.map((m) => m.subjectId) },
          },
          _count: { id: true },
        })
      : Promise.resolve([]),
  ]);

  const studentCountMap = new Map(
    studentCountsByClass.map((r) => [r.class_id, r._count.id])
  );
  const markCountMap = new Map(
    markCountsByPair.map((r) => [r.subject_id, r._count.id])
  );

  const subjectCards = mappedSubjects.map((m) => {
    const totalStudents = studentCountMap.get(m.classId) ?? 0;
    const enteredCount = markCountMap.get(m.subjectId) ?? 0;
    const statusLabel =
      totalStudents > 0 && enteredCount >= totalStudents
        ? 'Completed'
        : enteredCount > 0
        ? `${enteredCount}/${totalStudents} Entered`
        : 'Draft Pending';
    return {
      ...m,
      classLabel: `${m.className} - ${m.section}`,
      studentCount: totalStudents,
      enteredCount,
      statusLabel,
    };
  });

  return NextResponse.json({
    date: targetDateStr,
    todayIst: todayIst.toISOString().slice(0, 10),
    school,
    teacher: {
      id: dbTeacher.id,
      fullName: dbTeacher.full_name,
      loginCode: dbTeacher.login_code,
      isSuspended: teacherSuspended,
      suspensionReason: teacherSuspended
        ? dbTeacher.suspension_reason ?? 'Temporary suspension'
        : null,
    },
    activeExam: activeExam
      ? {
          id: activeExam.id,
          name: activeExam.name,
          academicYear: activeExam.academic_year,
          isPublished: activeExam.is_published,
        }
      : null,
    exams: exams.map((e) => ({
      id: e.id,
      name: e.name,
      academicYear: e.academic_year,
      isPublished: e.is_published,
    })),
    homeroom: homeroomPayload,
    mappedSubjects: subjectCards,
    notices: notices.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      priority: n.priority,
      audience: n.audience,
      publishedAt: n.published_at,
    })),
    todayPraises: todayPraises.map((p) => ({
      id: p.id,
      recipientType: p.recipient_type,
      visibility: p.visibility,
      title: p.title,
      message: p.message,
      clapCount: p.clap_count,
      createdAt: p.created_at,
      givenByName: p.author.full_name,
      student: p.student,
      teacher: p.user,
    })),
  });
}
