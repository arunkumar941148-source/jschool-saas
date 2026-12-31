import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { redis } from '@/lib/redis';
import {
  calculateAttendancePercentage,
  calculateExamResult,
} from '@/lib/calculations';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ shareToken: string }> }
) {
  if (process.env.ENABLE_LEGACY_SHARE_LINKS !== 'true') {
    return NextResponse.json(
      { error: 'Legacy share links are disabled. Please sign in at /login.' },
      { status: 404 }
    );
  }

  const { shareToken } = await context.params;
  if (!shareToken) {
    return NextResponse.json({ error: 'Missing token' }, { status: 400 });
  }

  const cacheKey = `parent:${shareToken}`;
  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
    const cached = await redis.get(cacheKey);
    if (cached) {
      return NextResponse.json(JSON.parse(cached));
    }
  } catch {
    // Fallback to DB if Redis is unavailable
  }

  const student = await prisma.student.findUnique({
    where: { share_token: shareToken },
    include: {
      school: {
        select: {
          id: true,
          name: true,
          code: true,
          logo_url: true,
          address: true,
          academic_year: true,
          enable_fee_alerts: true,
          enable_online_fees: true,
          enable_ticketing: true,
        },
      },
      class: {
        select: { id: true, name: true, section: true },
      },
    },
  });

  if (!student || !student.is_active) {
    return NextResponse.json(
      { error: 'Student link not found or inactive' },
      { status: 404 }
    );
  }

  const [attendanceRows, publishedExams, notices] = await Promise.all([
    prisma.attendance.findMany({
      where: {
        school_id: student.school_id,
        student_id: student.id,
      },
      select: { status: true, date: true },
      orderBy: { date: 'desc' },
    }),
    prisma.exam.findMany({
      where: {
        school_id: student.school_id,
        is_published: true,
      },
      orderBy: { created_at: 'desc' },
    }),
    prisma.notice.findMany({
      where: {
        school_id: student.school_id,
        OR: [{ target_class_id: null }, { target_class_id: student.class_id }],
      },
      orderBy: { published_at: 'desc' },
      take: 10,
    }),
  ]);

  const presentDays = attendanceRows.filter((a) => a.status === 'PRESENT').length;
  const absentDays = attendanceRows.filter((a) => a.status === 'ABSENT').length;
  const leaveDays = attendanceRows.filter((a) => a.status === 'LEAVE').length;
  const totalDays = attendanceRows.length;
  const attendancePct = calculateAttendancePercentage(presentDays, totalDays);

  let latestExam: {
    id: string;
    name: string;
    academicYear: string;
    result: ReturnType<typeof calculateExamResult>;
  } | null = null;

  if (publishedExams.length > 0) {
    const exam = publishedExams[0];
    const marks = await prisma.mark.findMany({
      where: {
        school_id: student.school_id,
        exam_id: exam.id,
        student_id: student.id,
      },
      include: { subject: true },
      orderBy: { subject: { name: 'asc' } },
    });

    if (marks.length > 0) {
      latestExam = {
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
    }
  }

  const payload = {
    school: student.school,
    student: {
      id: student.id,
      fullName: student.full_name,
      admissionNo: student.admission_no,
      rollNo: student.roll_no,
      parentName: student.parent_name,
      className: student.class.name,
      section: student.class.section,
      shareToken: student.share_token,
    },
    attendance: {
      percentage: attendancePct,
      totalDays,
      presentDays,
      absentDays,
      leaveDays,
    },
    latestExam,
    notices,
  };

  try {
    await redis.set(cacheKey, JSON.stringify(payload), 'EX', 30);
  } catch {
    // Non-blocking
  }

  return NextResponse.json(payload);
}
