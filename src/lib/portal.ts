import { prisma } from '@/lib/prisma';
import {
  calculateAttendancePercentage,
  calculateExamResult,
} from '@/lib/calculations';
import { getTodayUtcDate } from '@/lib/academicYear';
import { isStudentRusticatedOnDate } from '@/lib/discipline';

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
  rustication: {
    isActive: boolean;
    isPermanent: boolean;
    from: Date | null;
    to: Date | null;
    reason: string | null;
  } | null;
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
    priority: string;
    audience: string;
    published_at: Date;
    updated_at: Date;
  }>;
  praises: Array<{
    id: string;
    recipientType: 'STUDENT' | 'TEACHER';
    visibility: string;
    title: string;
    message: string;
    clapCount: number;
    revokedAt: Date | null;
    givenByName: string;
    createdAt: Date;
    student: {
      id: string;
      full_name: string;
      admission_no: string;
      classLabel?: string;
    } | null;
    teacher: {
      id: string;
      full_name: string;
      login_code: string;
      role?: string;
    } | null;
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
  options: { includeFeeStatus: boolean; parentUserId?: string }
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

  const todayUtc = getTodayUtcDate();

  const [attendanceRows, publishedExams, notices, praises] = await Promise.all([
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
        OR: [
          { audience: 'ALL_SCHOOL', target_class_id: null },
          { audience: 'SPECIFIC_CLASS', target_class_id: student.class_id },
          { audience: 'SPECIFIC_STUDENT', target_student_id: student.id },
          ...(options.parentUserId
            ? [
                {
                  audience: 'SPECIFIC_PARENT' as const,
                  target_user_id: options.parentUserId,
                },
              ]
            : []),
        ],
      },
      select: {
        id: true,
        title: true,
        body: true,
        category: true,
        priority: true,
        audience: true,
        published_at: true,
        updated_at: true,
      },
      orderBy: { published_at: 'desc' },
      take: 10,
    }),
    prisma.praise.findMany({
      where: options.parentUserId
        ? {
            school_id: schoolId,
            recipient_type: 'STUDENT',
            student_id: student.id,
            revoked_at: null,
            visibility: { in: ['PARENT_SCOPED', 'HALL_OF_FAME'] },
          }
        : {
            school_id: schoolId,
            revoked_at: null,
            OR: [
              { visibility: 'CAMPUS_WALL' },
              {
                recipient_type: 'STUDENT',
                student_id: student.id,
                visibility: { in: ['PRIVATE', 'PARENT_SCOPED', 'HALL_OF_FAME'] },
              },
            ],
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
        user: { select: { id: true, full_name: true, login_code: true, role: true } },
        author: { select: { full_name: true } },
      },
      orderBy: { created_at: 'desc' },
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
  const isRusticatedNow = isStudentRusticatedOnDate(student, todayUtc);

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
    rustication: isRusticatedNow
      ? {
          isActive: true,
          isPermanent: student.is_permanently_rusticated,
          from: student.rusticated_from,
          to: student.rusticated_to,
          reason: student.rustication_reason,
        }
      : null,
    attendance: {
      percentage,
      totalDays,
      presentDays,
      absentDays,
      leaveDays,
    },
    latestExam,
    notices,
    praises: praises.map((p) => ({
      id: p.id,
      recipientType: p.recipient_type,
      visibility: p.visibility,
      title: p.title,
      message: p.message,
      clapCount: p.clap_count,
      revokedAt: p.revoked_at,
      givenByName: p.author.full_name,
      createdAt: p.created_at,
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
