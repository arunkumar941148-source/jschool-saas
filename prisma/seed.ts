import { PrismaClient, AttendanceStatus, UserRole } from '@prisma/client';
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
  console.log('Seeding Demo Public School (DEMO01) & Springfield Academy (SPR02)...');

  const passwordHash = await bcrypt.hash('Demo@1234', 10);

  // 1. Primary School: Demo Public School (DEMO01)
  const demoSchool = await prisma.school.upsert({
    where: { code: 'DEMO01' },
    update: {},
    create: {
      name: 'Demo Public School',
      code: 'DEMO01',
      address: 'Sector 14, Knowledge Park, New Delhi - 110001',
      academic_year: '2026-27',
      enable_fee_alerts: false,
      enable_online_fees: false,
      enable_ticketing: false,
    },
  });

  // 2. Staff Accounts for DEMO01
  const owner = await prisma.user.upsert({
    where: { email: 'owner@demo01.edu' },
    update: {},
    create: {
      school_id: demoSchool.id,
      full_name: 'Rajeshwari Menon',
      email: 'owner@demo01.edu',
      phone: '9810000001',
      password_hash: passwordHash,
      role: UserRole.SCHOOL_OWNER,
    },
  });

  await prisma.user.upsert({
    where: { email: 'clerk@demo01.edu' },
    update: {},
    create: {
      school_id: demoSchool.id,
      full_name: 'Suresh Nair',
      email: 'clerk@demo01.edu',
      phone: '9810000002',
      password_hash: passwordHash,
      role: UserRole.ADMIN_CLERK,
    },
  });

  const teacher1 = await prisma.user.upsert({
    where: { email: 'teacher1@demo01.edu' },
    update: {},
    create: {
      school_id: demoSchool.id,
      full_name: 'Priya Deshmukh',
      email: 'teacher1@demo01.edu',
      phone: '9810000003',
      password_hash: passwordHash,
      role: UserRole.TEACHER,
    },
  });

  const teacher2 = await prisma.user.upsert({
    where: { email: 'teacher2@demo01.edu' },
    update: {},
    create: {
      school_id: demoSchool.id,
      full_name: 'Vikram Kulkarni',
      email: 'teacher2@demo01.edu',
      phone: '9810000004',
      password_hash: passwordHash,
      role: UserRole.TEACHER,
    },
  });

  // 3. Classes: Class 6-A, Class 7-A, Class 8-A
  const classConfigs = [
    { name: 'Class 6', section: 'A', teacherId: teacher1.id, prefix: '6A' },
    { name: 'Class 7', section: 'A', teacherId: teacher2.id, prefix: '7A' },
    { name: 'Class 8', section: 'A', teacherId: teacher1.id, prefix: '8A' },
  ];

  const createdClasses = [];
  for (const cfg of classConfigs) {
    const cls = await prisma.class.upsert({
      where: {
        school_id_name_section: {
          school_id: demoSchool.id,
          name: cfg.name,
          section: cfg.section,
        },
      },
      update: { class_teacher_id: cfg.teacherId },
      create: {
        school_id: demoSchool.id,
        name: cfg.name,
        section: cfg.section,
        class_teacher_id: cfg.teacherId,
      },
    });
    createdClasses.push({ cls, prefix: cfg.prefix });
  }

  // 4. Subjects (5 per class) & Students (30 per class = 90 total)
  const allStudents: Array<{ id: string; classId: string; index: number }> = [];
  const classSubjectsMap = new Map<string, Array<{ id: string; name: string; maxMarks: number }>>();

  for (let cIdx = 0; cIdx < createdClasses.length; cIdx++) {
    const { cls, prefix } = createdClasses[cIdx];
    const subjectsForClass: Array<{ id: string; name: string; maxMarks: number }> = [];

    for (const subName of SUBJECT_NAMES) {
      const subject = await prisma.subject.upsert({
        where: {
          school_id_class_id_name: {
            school_id: demoSchool.id,
            class_id: cls.id,
            name: subName,
          },
        },
        update: {},
        create: {
          school_id: demoSchool.id,
          class_id: cls.id,
          name: subName,
          max_marks: 100,
        },
      });
      subjectsForClass.push({ id: subject.id, name: subject.name, maxMarks: subject.max_marks });
    }
    classSubjectsMap.set(cls.id, subjectsForClass);

    for (let i = 1; i <= 30; i++) {
      const firstName = FIRST_NAMES[(i - 1 + cIdx * 7) % FIRST_NAMES.length];
      const lastName = LAST_NAMES[(i - 1 + cIdx * 3) % LAST_NAMES.length];
      const admissionNo = `DEMO-${prefix}-${String(i).padStart(3, '0')}`;
      const shareToken =
        cIdx === 0 && i === 1
          ? 'demo-student-aarav-01'
          : deterministicToken(`${demoSchool.code}-${admissionNo}`);

      const student = await prisma.student.upsert({
        where: {
          school_id_admission_no: {
            school_id: demoSchool.id,
            admission_no: admissionNo,
          },
        },
        update: {},
        create: {
          school_id: demoSchool.id,
          class_id: cls.id,
          admission_no: admissionNo,
          roll_no: i,
          full_name: `${firstName} ${lastName}`,
          parent_name: `Mr./Mrs. ${lastName}`,
          parent_phone: `98${String(10000000 + cIdx * 100 + i).slice(0, 8)}`,
          share_token: shareToken,
        },
      });
      allStudents.push({ id: student.id, classId: cls.id, index: i + cIdx * 30 });
    }
  }

  // 5. 30 Days of Historical Attendance
  const existingAttendanceCount = await prisma.attendance.count({
    where: { school_id: demoSchool.id },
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
      const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - d));
      for (const st of allStudents) {
        const mod = (st.index + d) % 20;
        let status: AttendanceStatus = AttendanceStatus.PRESENT;
        if (mod === 0) status = AttendanceStatus.ABSENT;
        else if (mod === 10) status = AttendanceStatus.LEAVE;

        attendanceRecords.push({
          school_id: demoSchool.id,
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

  // 6. Published Exam: Mid-Term 2026-27 + Complete Marks
  const exam = await prisma.exam.upsert({
    where: {
      school_id_name_academic_year: {
        school_id: demoSchool.id,
        name: 'Mid-Term 2026-27',
        academic_year: '2026-27',
      },
    },
    update: { is_published: true },
    create: {
      school_id: demoSchool.id,
      name: 'Mid-Term 2026-27',
      academic_year: '2026-27',
      is_published: true,
    },
  });

  const existingMarksCount = await prisma.mark.count({
    where: { school_id: demoSchool.id, exam_id: exam.id },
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
        const score = 62 + ((st.index * 7 + sIdx * 11) % 36); // 62..97
        marksRecords.push({
          school_id: demoSchool.id,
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

  // 7. 3 Sample Notices
  const existingNoticesCount = await prisma.notice.count({
    where: { school_id: demoSchool.id },
  });

  if (existingNoticesCount === 0) {
    await prisma.notice.createMany({
      data: [
        {
          school_id: demoSchool.id,
          title: 'Mid-Term 2026-27 Results Published',
          body: 'Parents can now view subject-wise marks and download the official A4 PDF marksheet directly from their student web-link.',
          target_class_id: null,
        },
        {
          school_id: demoSchool.id,
          title: 'Annual Science Exhibition — Jan 18',
          body: 'All Class 6, 7, and 8 students are invited to submit project models to their respective science teachers by Jan 12.',
          target_class_id: null,
        },
        {
          school_id: demoSchool.id,
          title: 'Class 6-A Parent-Teacher Meeting',
          body: 'PTM for Class 6-A will be held this Saturday from 9:30 AM to 12:30 PM in Room 104.',
          target_class_id: createdClasses[0].cls.id,
        },
      ],
    });
  }

  // 8. Second Tenant School for Isolation Testing: Springfield Academy (SPR02)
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
    where: { email: 'owner@spr02.edu' },
    update: {},
    create: {
      school_id: schoolB.id,
      full_name: 'Anil Kapoor',
      email: 'owner@spr02.edu',
      phone: '9900000001',
      password_hash: passwordHash,
      role: UserRole.SCHOOL_OWNER,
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

  console.log('Seed completed! Owner:', owner.email);
  console.log('Sample Parent Link: /p/demo-student-aarav-01');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
