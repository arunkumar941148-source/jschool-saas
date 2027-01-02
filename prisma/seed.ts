import {
  PrismaClient,
  AttendanceStatus,
  NoticeAudience,
  NoticeCategory,
  NoticePriority,
  PraiseRecipientType,
  PraiseVisibility,
  RequestCategory,
  RequestStatus,
  UserRole,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const prisma = new PrismaClient();

const FIRST_NAMES = [
  'Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan',
  'Ananya', 'Diya', 'Saanvi', 'Aadhya', 'Kiara', 'Myra', 'Pari', 'Ira', 'Riya', 'Kavya',
  'Rohan', 'Kabir', 'Dev', 'Nikhil', 'Pranav', 'Tanvi', 'Meera', 'Nisha', 'Pooja', 'Sneha',
];

const LAST_NAMES = [
  'Sharma', 'Verma', 'Patel', 'Gupta', 'Singh', 'Kumar', 'Joshi', 'Mehta', 'Nair', 'Reddy',
  'Kulkarni', 'Deshmukh', 'Agarwal', 'Chauhan', 'Malhotra',
];

const SUBJECT_NAMES = ['Mathematics', 'Science', 'English', 'Social Studies', 'Hindi'];

function deterministicToken(seed: string): string {
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 24);
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Refusing to run prisma/seed.ts in production environment.'
    );
  }

  console.log('Seeding JSchool SaaS (GSA, SPR02, SYS)...');

  // Local/E2E test credentials only (hashed with bcrypt before storage)
  const staffPasswordHash = await bcrypt.hash('Demo@1234', 10);
  const demoPinHash = await bcrypt.hash('123456', 10);

  // 0. Platform Tenant for SUPER_ADMIN (SYSA01)
  const sysSchool = await prisma.school.upsert({
    where: { code: 'SYS' },
    update: {},
    create: {
      name: 'JSchool Platform Admin',
      code: 'SYS',
      address: 'Platform HQ',
      academic_year: '2026-27',
    },
  });

  await prisma.user.upsert({
    where: { login_code: 'SYSA01' },
    update: {},
    create: {
      school_id: sysSchool.id,
      login_code: 'SYSA01',
      full_name: 'Platform Super Admin',
      email: null,
      phone: '9000000001',
      password_hash: staffPasswordHash,
      role: UserRole.SUPER_ADMIN,
    },
  });

  // 1. Primary Demo School: Gyan Sthali Academy (GSA)
  const gsaSchool = await prisma.school.upsert({
    where: { code: 'GSA' },
    update: {
      name: 'Gyan Sthali Academy',
      enable_fee_alerts: true,
      enable_ticketing: true,
    },
    create: {
      name: 'Gyan Sthali Academy',
      code: 'GSA',
      address: 'Sector 14, Knowledge Park, New Delhi - 110001',
      academic_year: '2026-27',
      enable_fee_alerts: true,
      enable_online_fees: false,
      enable_ticketing: true,
    },
  });

  // 2. Staff Accounts for GSA (unified login_code)
  const owner = await prisma.user.upsert({
    where: { login_code: 'GSAO01' },
    update: { school_id: gsaSchool.id },
    create: {
      school_id: gsaSchool.id,
      login_code: 'GSAO01',
      full_name: 'Rajeshwari Menon',
      email: 'owner@gsa.edu',
      phone: '9810000001',
      password_hash: staffPasswordHash,
      role: UserRole.SCHOOL_OWNER,
    },
  });

  const clerk = await prisma.user.upsert({
    where: { login_code: 'GSAC01' },
    update: { school_id: gsaSchool.id },
    create: {
      school_id: gsaSchool.id,
      login_code: 'GSAC01',
      full_name: 'Suresh Nair',
      email: 'clerk@gsa.edu',
      phone: '9810000002',
      password_hash: staffPasswordHash,
      role: UserRole.ADMIN_CLERK,
    },
  });

  const teacher1 = await prisma.user.upsert({
    where: { login_code: 'GSAT01' },
    update: { school_id: gsaSchool.id },
    create: {
      school_id: gsaSchool.id,
      login_code: 'GSAT01',
      full_name: 'Priya Deshmukh',
      email: 'teacher1@gsa.edu',
      phone: '9810000003',
      password_hash: staffPasswordHash,
      role: UserRole.TEACHER,
    },
  });

  const teacher2 = await prisma.user.upsert({
    where: { login_code: 'GSAT02' },
    update: { school_id: gsaSchool.id },
    create: {
      school_id: gsaSchool.id,
      login_code: 'GSAT02',
      full_name: 'Vikram Kulkarni',
      email: 'teacher2@gsa.edu',
      phone: '9810000004',
      password_hash: staffPasswordHash,
      role: UserRole.TEACHER,
    },
  });

  const teacher3 = await prisma.user.upsert({
    where: { login_code: 'GSAT03' },
    update: { school_id: gsaSchool.id },
    create: {
      school_id: gsaSchool.id,
      login_code: 'GSAT03',
      full_name: 'Neha Verma',
      email: 'teacher3@gsa.edu',
      phone: '9810000005',
      password_hash: staffPasswordHash,
      role: UserRole.TEACHER,
    },
  });

  const teacher4 = await prisma.user.upsert({
    where: { login_code: 'GSAT04' },
    update: { school_id: gsaSchool.id },
    create: {
      school_id: gsaSchool.id,
      login_code: 'GSAT04',
      full_name: 'Rohan Joshi',
      email: 'teacher4@gsa.edu',
      phone: '9810000006',
      password_hash: staffPasswordHash,
      role: UserRole.TEACHER,
    },
  });

  // 3. Parent & Student demo accounts (GSAP01 linked to 2 siblings, GSAS01 linked to 1st)
  const demoParent = await prisma.user.upsert({
    where: { login_code: 'GSAP01' },
    update: { school_id: gsaSchool.id },
    create: {
      school_id: gsaSchool.id,
      login_code: 'GSAP01',
      full_name: 'Rajesh Sharma',
      email: null,
      phone: '9810000101',
      password_hash: demoPinHash,
      role: UserRole.PARENT,
    },
  });

  const demoStudentUser = await prisma.user.upsert({
    where: { login_code: 'GSAS01' },
    update: { school_id: gsaSchool.id },
    create: {
      school_id: gsaSchool.id,
      login_code: 'GSAS01',
      full_name: 'Aarav Sharma',
      email: null,
      phone: '9810000101',
      password_hash: demoPinHash,
      role: UserRole.STUDENT,
    },
  });

  // 4. Classes: Class 6-A (GSAT01), Class 7-A (GSAT02), Class 8-A (GSAT03)
  // Enforces max 1 active permanent Class Teacher seat per teacher.
  // GSAT04 is intentionally a Subject Teacher Only (no homeroom seat).
  const classConfigs = [
    { name: 'Class 6', section: 'A', teacherId: teacher1.id, prefix: '6A' },
    { name: 'Class 7', section: 'A', teacherId: teacher2.id, prefix: '7A' },
    { name: 'Class 8', section: 'A', teacherId: teacher3.id, prefix: '8A' },
  ];

  const createdClasses = [];
  for (const cfg of classConfigs) {
    const cls = await prisma.class.upsert({
      where: {
        school_id_name_section: {
          school_id: gsaSchool.id,
          name: cfg.name,
          section: cfg.section,
        },
      },
      update: { class_teacher_id: cfg.teacherId },
      create: {
        school_id: gsaSchool.id,
        name: cfg.name,
        section: cfg.section,
        class_teacher_id: cfg.teacherId,
      },
    });

    // Idempotent permanent ClassTeacherAssignment backfill
    const existingPerm = await prisma.classTeacherAssignment.findFirst({
      where: {
        school_id: gsaSchool.id,
        class_id: cls.id,
        type: 'PERMANENT',
        is_active: true,
      },
    });
    if (!existingPerm) {
      // Ensure target teacher doesn't hold another active permanent seat before inserting
      await prisma.classTeacherAssignment.updateMany({
        where: {
          school_id: gsaSchool.id,
          teacher_id: cfg.teacherId,
          type: 'PERMANENT',
          is_active: true,
        },
        data: { is_active: false },
      });
      await prisma.classTeacherAssignment.create({
        data: {
          school_id: gsaSchool.id,
          class_id: cls.id,
          teacher_id: cfg.teacherId,
          type: 'PERMANENT',
          is_active: true,
          assigned_by: owner.id,
        },
      });
    } else if (existingPerm.teacher_id !== cfg.teacherId) {
      await prisma.classTeacherAssignment.updateMany({
        where: {
          school_id: gsaSchool.id,
          OR: [{ class_id: cls.id }, { teacher_id: cfg.teacherId }],
          type: 'PERMANENT',
          is_active: true,
        },
        data: { is_active: false },
      });
      await prisma.classTeacherAssignment.create({
        data: {
          school_id: gsaSchool.id,
          class_id: cls.id,
          teacher_id: cfg.teacherId,
          type: 'PERMANENT',
          is_active: true,
          assigned_by: owner.id,
        },
      });
    }

    createdClasses.push({ cls, prefix: cfg.prefix, teacherId: cfg.teacherId });
  }

  // Subject specialist ownership matrix:
  // - Mathematics: GSAT01 (Priya) across 6-A, 7-A, 8-A
  // - Science: GSAT02 (Vikram) across 6-A, 7-A, 8-A
  // - English: GSAT03 (Neha) across 6-A, 7-A, 8-A
  // - Social Studies: GSAT04 (Rohan - subject-only) across 6-A, 7-A, 8-A
  // - Hindi: GSAT03 in 7-A & 8-A, GSAT04 in 6-A
  const getSubjectTeacherId = (classPrefix: string, subjectName: string): string => {
    if (subjectName === 'Mathematics') return teacher1.id;
    if (subjectName === 'Science') return teacher2.id;
    if (subjectName === 'English') return teacher3.id;
    if (subjectName === 'Social Studies') return teacher4.id;
    if (subjectName === 'Hindi') return classPrefix === '6A' ? teacher4.id : teacher3.id;
    return teacher1.id;
  };

  // 5. Subjects (5 per class) & Students (30 per class = 90 total)
  const allStudents: Array<{ id: string; classId: string; index: number; admissionNo: string }> = [];
  const classSubjectsMap = new Map<string, Array<{ id: string; name: string; maxMarks: number }>>();

  for (let cIdx = 0; cIdx < createdClasses.length; cIdx++) {
    const { cls, prefix } = createdClasses[cIdx];
    const subjectsForClass: Array<{ id: string; name: string; maxMarks: number }> = [];

    for (const subName of SUBJECT_NAMES) {
      const assignedTeacherId = getSubjectTeacherId(prefix, subName);
      const subject = await prisma.subject.upsert({
        where: {
          school_id_class_id_name: {
            school_id: gsaSchool.id,
            class_id: cls.id,
            name: subName,
          },
        },
        update: { teacher_id: assignedTeacherId },
        create: {
          school_id: gsaSchool.id,
          class_id: cls.id,
          teacher_id: assignedTeacherId,
          name: subName,
          max_marks: 100,
        },
      });
      await prisma.subjectTeacherMapping.upsert({
        where: {
          school_id_class_id_subject_id_teacher_id: {
            school_id: gsaSchool.id,
            class_id: cls.id,
            subject_id: subject.id,
            teacher_id: assignedTeacherId,
          },
        },
        update: {},
        create: {
          school_id: gsaSchool.id,
          class_id: cls.id,
          subject_id: subject.id,
          teacher_id: assignedTeacherId,
          assigned_by: owner.id,
        },
      });
      subjectsForClass.push({ id: subject.id, name: subject.name, maxMarks: subject.max_marks });
    }
    classSubjectsMap.set(cls.id, subjectsForClass);

    for (let i = 1; i <= 30; i++) {
      const firstName = FIRST_NAMES[(i - 1 + cIdx * 7) % FIRST_NAMES.length];
      const lastName = LAST_NAMES[(i - 1 + cIdx * 3) % LAST_NAMES.length];
      const admissionNo = `GSA-${prefix}-${String(i).padStart(3, '0')}`;
      const isSiblingOne = cIdx === 0 && i === 1;
      const isSiblingTwo = cIdx === 0 && i === 2;

      const shareToken = isSiblingOne
        ? 'demo-student-aarav-01'
        : deterministicToken(`${gsaSchool.code}-${admissionNo}`);

      const student = await prisma.student.upsert({
        where: {
          school_id_admission_no: {
            school_id: gsaSchool.id,
            admission_no: admissionNo,
          },
        },
        update: isSiblingOne
          ? { user_id: demoStudentUser.id, parent_name: 'Rajesh Sharma', parent_phone: '9810000101' }
          : isSiblingTwo
          ? { parent_name: 'Rajesh Sharma', parent_phone: '9810000101' }
          : {},
        create: {
          school_id: gsaSchool.id,
          class_id: cls.id,
          user_id: isSiblingOne ? demoStudentUser.id : null,
          admission_no: admissionNo,
          roll_no: i,
          full_name: `${firstName} ${lastName}`,
          parent_name:
            isSiblingOne || isSiblingTwo ? 'Rajesh Sharma' : `Mr./Mrs. ${lastName}`,
          parent_phone:
            isSiblingOne || isSiblingTwo
              ? '9810000101'
              : `98${String(10000000 + cIdx * 100 + i).slice(0, 8)}`,
          share_token: shareToken,
        },
      });
      allStudents.push({ id: student.id, classId: cls.id, index: i + cIdx * 30, admissionNo });

      // Link GSAP01 to first 2 students (multi-child switcher)
      if (isSiblingOne || isSiblingTwo) {
        await prisma.parentStudent.upsert({
          where: {
            parent_user_id_student_id: {
              parent_user_id: demoParent.id,
              student_id: student.id,
            },
          },
          update: {},
          create: {
            school_id: gsaSchool.id,
            parent_user_id: demoParent.id,
            student_id: student.id,
          },
        });
      }
    }
  }

  // Initialize LoginCodeCounter for GSA so future imports never collide
  const gsaCounters: Array<{ role: UserRole; last_number: number }> = [
    { role: UserRole.SCHOOL_OWNER, last_number: 1 },
    { role: UserRole.ADMIN_CLERK, last_number: 1 },
    { role: UserRole.TEACHER, last_number: 4 },
    { role: UserRole.PARENT, last_number: 1 },
    { role: UserRole.STUDENT, last_number: 1 },
  ];
  for (const c of gsaCounters) {
    await prisma.loginCodeCounter.upsert({
      where: { school_id_role: { school_id: gsaSchool.id, role: c.role } },
      update: {},
      create: {
        school_id: gsaSchool.id,
        role: c.role,
        last_number: c.last_number,
      },
    });
  }

  // 6. 30 Days of Historical Attendance
  const existingAttendanceCount = await prisma.attendance.count({
    where: { school_id: gsaSchool.id },
  });

  if (existingAttendanceCount === 0) {
    const today = new Date();
    const attendanceRecords: Array<{
      school_id: string;
      class_id: string;
      student_id: string;
      date: Date;
      status: AttendanceStatus;
      marked_by: string;
    }> = [];

    for (let d = 1; d <= 30; d++) {
      const date = new Date(
        Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - d)
      );
      for (const st of allStudents) {
        const mod = (st.index + d) % 20;
        let status: AttendanceStatus = AttendanceStatus.PRESENT;
        if (mod === 0) status = AttendanceStatus.ABSENT;
        else if (mod === 10) status = AttendanceStatus.LEAVE;

        attendanceRecords.push({
          school_id: gsaSchool.id,
          class_id: st.classId,
          student_id: st.id,
          date,
          status,
          marked_by: teacher1.id,
        });
      }
    }

    await prisma.attendance.createMany({
      data: attendanceRecords,
      skipDuplicates: true,
    });
  }

  // Ensure 2 students have <75% YTD attendance so Principal low-attendance alerts are populated
  const lowAttendanceAdmNos = ['GSA-6A-003', 'GSA-7A-003'];
  const lowStudents = allStudents.filter((s) =>
    lowAttendanceAdmNos.includes(s.admissionNo)
  );
  for (const st of lowStudents) {
    const today = new Date();
    const datesToMarkAbsent: Date[] = [];
    for (let d = 1; d <= 12; d++) {
      datesToMarkAbsent.push(
        new Date(
          Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - d)
        )
      );
    }
    await prisma.attendance.updateMany({
      where: {
        school_id: gsaSchool.id,
        student_id: st.id,
        date: { in: datesToMarkAbsent },
      },
      data: { status: AttendanceStatus.ABSENT },
    });
  }

  // 6b. 30 Days of Staff Attendance (marked by clerk; GSAT02 intentionally <75% YTD for alerts)
  const existingStaffAttCount = await prisma.staffAttendance.count({
    where: { school_id: gsaSchool.id },
  });

  if (existingStaffAttCount === 0) {
    const today = new Date();
    const staffAttRecords: Array<{
      school_id: string;
      user_id: string;
      date: Date;
      status: AttendanceStatus;
      marked_by: string;
    }> = [];

    const staffList = [
      { id: clerk.id, absentDays: new Set([14]), leaveDays: new Set<number>() },
      { id: teacher1.id, absentDays: new Set([5]), leaveDays: new Set([18]) },
      {
        id: teacher2.id,
        absentDays: new Set([2, 4, 7, 10, 13, 16, 19, 22]),
        leaveDays: new Set([9, 25]),
      },
    ];

    for (let d = 1; d <= 30; d++) {
      const date = new Date(
        Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - d)
      );
      for (const s of staffList) {
        let status: AttendanceStatus = AttendanceStatus.PRESENT;
        if (s.absentDays.has(d)) status = AttendanceStatus.ABSENT;
        else if (s.leaveDays.has(d)) status = AttendanceStatus.LEAVE;
        staffAttRecords.push({
          school_id: gsaSchool.id,
          user_id: s.id,
          date,
          status,
          marked_by: clerk.id,
        });
      }
    }

    await prisma.staffAttendance.createMany({
      data: staffAttRecords,
      skipDuplicates: true,
    });
  }

  // 7. Published Exam: Mid-Term 2026-27 + Complete Marks
  const exam = await prisma.exam.upsert({
    where: {
      school_id_name_academic_year: {
        school_id: gsaSchool.id,
        name: 'Mid-Term 2026-27',
        academic_year: '2026-27',
      },
    },
    update: { is_published: true },
    create: {
      school_id: gsaSchool.id,
      name: 'Mid-Term 2026-27',
      academic_year: '2026-27',
      is_published: true,
    },
  });

  const existingMarksCount = await prisma.mark.count({
    where: { school_id: gsaSchool.id, exam_id: exam.id },
  });

  if (existingMarksCount === 0) {
    const marksRecords: Array<{
      school_id: string;
      exam_id: string;
      student_id: string;
      subject_id: string;
      marks_obtained: number;
      max_marks: number;
    }> = [];

    for (const st of allStudents) {
      const subjects = classSubjectsMap.get(st.classId) || [];
      subjects.forEach((sub, sIdx) => {
        const score = 62 + ((st.index * 7 + sIdx * 11) % 36);
        marksRecords.push({
          school_id: gsaSchool.id,
          exam_id: exam.id,
          student_id: st.id,
          subject_id: sub.id,
          marks_obtained: score,
          max_marks: sub.maxMarks,
        });
      });
    }

    await prisma.mark.createMany({
      data: marksRecords,
      skipDuplicates: true,
    });
  }

  // 8. Sample Notices (mix of EXECUTIVE and ROUTINE)
  const existingNoticesCount = await prisma.notice.count({
    where: { school_id: gsaSchool.id },
  });

  if (existingNoticesCount === 0) {
    await prisma.notice.createMany({
      data: [
        {
          school_id: gsaSchool.id,
          title: 'Mid-Term 2026-27 Results Published',
          body: 'Parents and students can now view subject-wise marks and download the official A4 PDF marksheet from their dashboard.',
          category: NoticeCategory.EXECUTIVE,
          priority: NoticePriority.IMPORTANT,
          audience: NoticeAudience.ALL_SCHOOL,
          target_class_id: null,
          created_by: owner.id,
        },
        {
          school_id: gsaSchool.id,
          title: 'Annual Science Exhibition — Jan 18',
          body: 'All Class 6, 7, and 8 students are invited to submit project models to their respective science teachers by Jan 12.',
          category: NoticeCategory.ROUTINE,
          priority: NoticePriority.INFO,
          audience: NoticeAudience.ALL_SCHOOL,
          target_class_id: null,
          created_by: clerk.id,
        },
        {
          school_id: gsaSchool.id,
          title: 'Class 6-A Parent-Teacher Meeting',
          body: 'PTM for Class 6-A will be held this Saturday from 9:30 AM to 12:30 PM in Room 104.',
          category: NoticeCategory.ROUTINE,
          priority: NoticePriority.INFO,
          audience: NoticeAudience.SPECIFIC_CLASS,
          target_class_id: createdClasses[0].cls.id,
          created_by: clerk.id,
        },
      ],
    });
  }

  // Ensure a sample URGENT STAFF_ONLY notice exists for audience filtering checks
  const existingStaffNotice = await prisma.notice.findFirst({
    where: {
      school_id: gsaSchool.id,
      audience: NoticeAudience.STAFF_ONLY,
    },
  });
  if (!existingStaffNotice) {
    await prisma.notice.create({
      data: {
        school_id: gsaSchool.id,
        title: 'Faculty Review Meeting — 3:30 PM',
        body: 'All teachers and clerks are requested to assemble in the Principal conference room at 3:30 PM today.',
        category: NoticeCategory.EXECUTIVE,
        priority: NoticePriority.URGENT,
        audience: NoticeAudience.STAFF_ONLY,
        created_by: owner.id,
      },
    });
  }

  // 8b. Sample Temporary Student Rustication (GSA-6A-004)
  const rusticatedCandidate = allStudents.find(
    (s) => s.admissionNo === 'GSA-6A-004'
  );
  if (rusticatedCandidate) {
    const today = new Date();
    const fromDate = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 1)
    );
    const toDate = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 5)
    );
    await prisma.student.update({
      where: { id: rusticatedCandidate.id },
      data: {
        is_permanently_rusticated: false,
        rusticated_from: fromDate,
        rusticated_to: toDate,
        rustication_reason: 'Temporary disciplinary suspension (demo sample).',
      },
    });
  }

  // 8c. Sample Student & Teacher Praises
  const existingPraisesCount = await prisma.praise.count({
    where: { school_id: gsaSchool.id },
  });
  if (existingPraisesCount === 0) {
    const firstStudent = allStudents.find((s) => s.admissionNo === 'GSA-6A-001');
    if (firstStudent) {
      await prisma.praise.create({
        data: {
          school_id: gsaSchool.id,
          recipient_type: PraiseRecipientType.STUDENT,
          student_id: firstStudent.id,
          visibility: PraiseVisibility.PARENT_SCOPED,
          title: 'Best Attendance & Discipline',
          message:
            'Keep up your outstanding consistency and classroom leadership this term!',
          given_by: owner.id,
        },
      });
    }
    await prisma.praise.create({
      data: {
        school_id: gsaSchool.id,
        recipient_type: PraiseRecipientType.TEACHER,
        user_id: teacher1.id,
        visibility: PraiseVisibility.STAFF_WALL,
        title: 'Outstanding Teaching',
        message:
          'Thank you for consistently completing attendance on time and mentoring Class 6-A.',
        given_by: owner.id,
      },
    });
  }

  // 8d. Sample Requests / Complaints for /requests inbox (enable_ticketing = true)
  const existingRequestsCount = await prisma.schoolRequest.count({
    where: { school_id: gsaSchool.id },
  });
  if (existingRequestsCount === 0) {
    const parentUser = await prisma.user.findUnique({
      where: { login_code: 'GSAP01' },
      select: { id: true },
    });
    const firstStudent = allStudents.find((s) => s.admissionNo === 'GSA-6A-001');
    if (parentUser && firstStudent) {
      await prisma.schoolRequest.create({
        data: {
          school_id: gsaSchool.id,
          raised_by_id: parentUser.id,
          raised_by_role: UserRole.PARENT,
          student_id: firstStudent.id,
          category: RequestCategory.DOCUMENT_REQUEST,
          subject: 'Bonafide Certificate Request',
          description:
            'Kindly issue a bonafide student certificate for Aarav Sharma for scholarship verification.',
          status: RequestStatus.OPEN,
        },
      });
    }
    await prisma.schoolRequest.create({
      data: {
        school_id: gsaSchool.id,
        raised_by_id: teacher1.id,
        raised_by_role: UserRole.TEACHER,
        category: RequestCategory.LEAVE,
        subject: 'Half-Day Leave Request (Friday)',
        description:
          'Requesting half-day leave on Friday afternoon for a family medical appointment. Substitute teacher arranged.',
        status: RequestStatus.IN_REVIEW,
        reply_note: 'Reviewing substitute timetable for Class 6-A.',
      },
    });
  }

  // 9. Second Tenant School for Isolation Testing: Springfield Academy (SPR02)
  const schoolB = await prisma.school.upsert({
    where: { code: 'SPR02' },
    update: {},
    create: {
      name: 'Springfield Academy',
      code: 'SPR02',
      address: '42 Oak Avenue, Bengaluru - 560001',
      academic_year: '2026-27',
    },
  });

  await prisma.user.upsert({
    where: { login_code: 'SPR02O01' },
    update: { school_id: schoolB.id },
    create: {
      school_id: schoolB.id,
      login_code: 'SPR02O01',
      full_name: 'Anil Kapoor',
      email: 'owner@spr02.edu',
      phone: '9900000001',
      password_hash: staffPasswordHash,
      role: UserRole.SCHOOL_OWNER,
    },
  });

  await prisma.loginCodeCounter.upsert({
    where: { school_id_role: { school_id: schoolB.id, role: UserRole.SCHOOL_OWNER } },
    update: {},
    create: {
      school_id: schoolB.id,
      role: UserRole.SCHOOL_OWNER,
      last_number: 1,
    },
  });

  const sprClass = await prisma.class.upsert({
    where: {
      school_id_name_section: {
        school_id: schoolB.id,
        name: 'Class 9',
        section: 'B',
      },
    },
    update: {},
    create: {
      school_id: schoolB.id,
      name: 'Class 9',
      section: 'B',
    },
  });

  await prisma.student.upsert({
    where: {
      school_id_admission_no: {
        school_id: schoolB.id,
        admission_no: 'SPR-9B-001',
      },
    },
    update: {},
    create: {
      school_id: schoolB.id,
      class_id: sprClass.id,
      admission_no: 'SPR-9B-001',
      roll_no: 1,
      full_name: 'Zoya Akhtar',
      parent_name: 'Farhan Akhtar',
      parent_phone: '9900000099',
      share_token: 'spr-student-zoya-01',
    },
  });

  console.log('Seed completed! (Credentials are not logged to output.)');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
