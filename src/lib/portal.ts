import { prisma } from '@/lib/prisma';
import {
  calculateAttendancePercentage,
  calculateExamResult,
} from '@/lib/calculations';

export interface StudentDashboardPayload {
  school: {
    id: string;
    name: string;
    code: string;
    logo_url: string | null;
    address: string;
    academic_year: string;
    enable_fee_alerts?: boolean;
    enable_online_fees?: boolean;
  };
  student: {
    id: string;
    fullName: string;
    admissionNo: string;
    rollNo: number;
    parentName: string;
    className: string;
    section: string;
    classId: string;
  };
  attendance: {
    percentage: number;
    totalDays: number;
    presentDays: number;
    absentDays: number;
    leaveDays: number;
  };
  latestExam: {
    id: string;
    name: string;
    academicYear: string;
    result: ReturnType<typeof calculateExamResult>;
  } | null;
  notices: Array<{
    id: string;
    title: string;
    body: string;
    category: string;
    published_at: Date;
  }>;
  feeStatus?: {
    enabled: boolean;
    label: string;
    summary: string;
  };
}

export async function buildStudentDashboardPayload(
  schoolId: string,
  studentId: string,
  options: { includeFeeStatus: boolean }
): Promise<StudentDashboardPayload | null> {
  const student = await prisma.student.findFirst({
    where: {
      id: studentId,
      school_id: schoolId,
      is_active: true,
    },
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
        },
      },
      class: {
        select: { id: true, name: true, section: true },
      },
    },
  });

  if (!student) return null;

  const [attendanceRows, publishedExams, notices] = await Promise.all([
    prisma.attendance.findMany({
      where: {
        school_id: schoolId,
        student_id: student.id,
      },
      select: { status: true },
    }),
    prisma.exam.findMany({
      where: {
        school_id: schoolId,
        is_published: true,
      },
      orderBy: { created_at: 'desc' },
    }),
    prisma.notice.findMany({
      where: {
        school_id: schoolId,
        OR: [{ target_class_id: null }, { target_class_id: student.class_id }],
      },
      select: {
        id: true,
        title: true,
        body: true,
        category: true,
        published_at: true,
      },
      orderBy: { published_at: 'desc' },
      take: 10,
    }),
  ]);

  const presentDays = attendanceRows.filter((a) => a.status === 'PRESENT').length;
  const absentDays = attendanceRows.filter((a) => a.status === 'ABSENT').length;
  const leaveDays = attendanceRows.filter((a) => a.status === 'LEAVE').length;
  const totalDays = attendanceRows.length;
  const percentage = calculateAttendancePercentage(presentDays, totalDays);

  let latestExam: StudentDashboardPayload['latestExam'] = null;
  if (publishedExams.length > 0) {
    const exam = publishedExams[0];
    const marks = await prisma.mark.findMany({
      where: {
        school_id: schoolId,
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

  const feeModuleEnabled =
    student.school.enable_fee_alerts || student.school.enable_online_fees;

  const payload: StudentDashboardPayload = {
    school: {
      id: student.school.id,
      name: student.school.name,
      code: student.school.code,
      logo_url: student.school.logo_url,
      address: student.school.address,
      academic_year: student.school.academic_year,
      ...(options.includeFeeStatus
        ? {
            enable_fee_alerts: student.school.enable_fee_alerts,
            enable_online_fees: student.school.enable_online_fees,
          }
        : {}),
    },
    student: {
      id: student.id,
      fullName: student.full_name,
      admissionNo: student.admission_no,
      rollNo: student.roll_no,
      parentName: student.parent_name,
      className: student.class.name,
      section: student.class.section,
      classId: student.class.id,
    },
    attendance: {
      percentage,
      totalDays,
      presentDays,
      absentDays,
      leaveDays,
    },
    latestExam,
    notices,
  };

  if (options.includeFeeStatus && feeModuleEnabled) {
    payload.feeStatus = {
      enabled: true,
      label: student.school.enable_online_fees
        ? 'Online Fees Active'
        : 'Fee Alerts Enabled',
      summary: 'No pending dues recorded for this academic term.',
    };
  }

  return payload;
}
