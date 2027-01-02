import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  calculateAttendancePercentage,
  calculateExamResult,
} from '@/lib/calculations';
import { getAcademicYearDateRange, getTodayIstDate, getTodayUtcDate } from '@/lib/academicYear';
import { getStudentRusticationStatus } from '@/lib/discipline';
import { canViewStudent360 } from '@/lib/teacherAcl';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
    'TEACHER',
  ]);
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid student id' }, { status: 400 });
  }

  if (user.role === 'TEACHER') {
    const allowed = await canViewStudent360(user, id, getTodayIstDate());
    if (!allowed) {
      return NextResponse.json(
        { error: 'Forbidden: Only the active Class Teacher can view full Student 360 profiles.' },
        { status: 403 }
      );
    }
  }

  const school = await prisma.school.findUnique({
    where: { id: user.schoolId },
    select: {
      id: true,
      name: true,
      code: true,
      academic_year: true,
      enable_fee_alerts: true,
      enable_online_fees: true,
    },
  });

  if (!school) {
    return NextResponse.json({ error: 'School not found' }, { status: 404 });
  }

  const student = await prisma.student.findFirst({
    where: { id, school_id: user.schoolId },
    include: {
      class: { select: { id: true, name: true, section: true } },
      user: { select: { id: true, login_code: true, is_active: true } },
      parent_links: {
        include: {
          parent: {
            select: {
              id: true,
              login_code: true,
              full_name: true,
              phone: true,
              children_links: {
                where: {
                  school_id: user.schoolId,
                  student_id: { not: id },
                },
                include: {
                  student: {
                    select: {
                      id: true,
                      full_name: true,
                      admission_no: true,
                      class: { select: { name: true, section: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      praises_received: {
        ...(user.role === 'TEACHER'
          ? {
              where: {
                revoked_at: null,
                visibility: { in: ['CAMPUS_WALL', 'HALL_OF_FAME'] },
              },
            }
          : {}),
        orderBy: { created_at: 'desc' },
        select: {
          id: true,
          visibility: true,
          title: true,
          message: true,
          revoked_at: true,
          clap_count: true,
          created_at: true,
          author: { select: { full_name: true } },
        },
      },
    },
  });

  if (!student) {
    return NextResponse.json({ error: 'Student not found' }, { status: 404 });
  }

  const { startDate, endDate } = getAcademicYearDateRange(school.academic_year);
  const todayUtc = getTodayUtcDate();

  const [attendanceRows, publishedExams] = await Promise.all([
    prisma.attendance.findMany({
      where: {
        school_id: user.schoolId,
        student_id: student.id,
        date: { gte: startDate, lte: endDate },
      },
      select: { date: true, status: true },
    }),
    prisma.exam.findMany({
      where: {
        school_id: user.schoolId,
        is_published: true,
      },
      orderBy: { created_at: 'desc' },
    }),
  ]);

  const todayRow = attendanceRows.find(
    (a) => a.date.getTime() === todayUtc.getTime()
  );
  const presentDays = attendanceRows.filter((a) => a.status === 'PRESENT').length;
  const absentDays = attendanceRows.filter((a) => a.status === 'ABSENT').length;
  const leaveDays = attendanceRows.filter((a) => a.status === 'LEAVE').length;
  const totalDays = attendanceRows.length;

  const examMarks = await Promise.all(
    publishedExams.map(async (exam) => {
      const marks = await prisma.mark.findMany({
        where: {
          school_id: user.schoolId,
          exam_id: exam.id,
          student_id: student.id,
        },
        include: { subject: true },
        orderBy: { subject: { name: 'asc' } },
      });
      if (marks.length === 0) return null;
      return {
        id: exam.id,
        name: exam.name,
        academicYear: exam.academic_year,
        result: calculateExamResult(
          marks.map((m) => ({
            subjectId: m.subject_id,
            subjectName: m.subject.name,
            marksObtained: Number(m.marks_obtained),
            maxMarks: Number(m.max_marks),
            remarks: m.remarks,
          }))
        ),
      };
    })
  );

  const parentLink = student.parent_links[0]?.parent ?? null;
  const siblings = parentLink
    ? parentLink.children_links.map((l) => ({
        id: l.student.id,
        fullName: l.student.full_name,
        admissionNo: l.student.admission_no,
        classLabel: `${l.student.class.name} - ${l.student.class.section}`,
      }))
    : [];

  return NextResponse.json({
    student: {
      id: student.id,
      fullName: student.full_name,
      admissionNo: student.admission_no,
      rollNo: student.roll_no,
      className: student.class.name,
      section: student.class.section,
      loginCode: student.user?.login_code ?? null,
      isActive: student.is_active,
    },
    rustication: {
      status: getStudentRusticationStatus(student, todayUtc),
      isPermanentlyRusticated: student.is_permanently_rusticated,
      from: student.rusticated_from,
      to: student.rusticated_to,
      reason: student.rustication_reason,
    },
    parent: {
      userId: parentLink?.id ?? null,
      name: student.parent_name,
      phone: student.parent_phone,
      loginCode: parentLink?.login_code ?? null,
      siblings,
    },
    attendance: {
      academicYear: school.academic_year,
      todayStatus: todayRow?.status ?? null,
      ytdPercentage: calculateAttendancePercentage(presentDays, totalDays),
      presentDays,
      absentDays,
      leaveDays,
      totalDays,
    },
    praises: student.praises_received.map((p) => ({
      id: p.id,
      visibility: p.visibility,
      title: p.title,
      message: p.message,
      revokedAt: p.revoked_at,
      clapCount: p.clap_count,
      givenByName: p.author.full_name,
      createdAt: p.created_at,
    })),
    exams: examMarks.filter((e): e is NonNullable<typeof e> => e !== null),
    feeModule: {
      enabled: school.enable_fee_alerts || school.enable_online_fees,
      statusLabel:
        school.enable_fee_alerts || school.enable_online_fees
          ? 'Fee alerts active (full ledger arrives in Phase 2)'
          : 'Fee module not enabled for this school',
    },
  });
}
