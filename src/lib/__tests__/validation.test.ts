import { describe, it, expect } from 'vitest';
import {
  loginSchema,
  csvStudentRowSchema,
  attendanceUpsertSchema,
  createExamSchema,
  publishExamSchema,
  marksUpsertSchema,
  createNoticeSchema,
  studentRusticationSchema,
  staffDisciplineSchema,
  createPraiseSchema,
  updateNoticeSchema,
  createRequestSchema,
  updateRequestSchema,
  sendBackExamSchema,
} from '../validation';

const VALID_UUID_1 = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_2 = '22222222-2222-4222-8222-222222222222';
const VALID_UUID_3 = '33333333-3333-4333-8333-333333333333';

describe('validation schemas', () => {
  describe('loginSchema', () => {
    it('accepts valid loginCode and password/PIN', () => {
      const result = loginSchema.safeParse({
        loginCode: 'GSAT01',
        password: 'Demo@1234',
      });
      expect(result.success).toBe(true);
    });

    it('accepts lowercase loginCode with surrounding whitespace', () => {
      const result = loginSchema.safeParse({
        loginCode: '  gsap01  ',
        password: '123456',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.loginCode).toBe('gsap01');
      }
    });

    it('rejects empty loginCode', () => {
      const result = loginSchema.safeParse({
        loginCode: '   ',
        password: 'Demo@1234',
      });
      expect(result.success).toBe(false);
    });

    it('rejects empty password', () => {
      const result = loginSchema.safeParse({
        loginCode: 'GSAO01',
        password: '',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('csvStudentRowSchema', () => {
    const validRow = {
      admissionNo: 'DEMO-6A-001',
      rollNo: '1',
      studentName: 'Aarav Sharma',
      className: 'Class 6',
      section: 'A',
      parentName: 'Rajesh Sharma',
      parentPhone: '9811100001',
    };

    it('accepts a valid student CSV row and coerces rollNo', () => {
      const result = csvStudentRowSchema.safeParse(validRow);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.rollNo).toBe(1);
      }
    });

    it('trims whitespace from string fields', () => {
      const result = csvStudentRowSchema.safeParse({
        ...validRow,
        admissionNo: '  DEMO-6A-002  ',
        studentName: '  Priya Verma  ',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.admissionNo).toBe('DEMO-6A-002');
        expect(result.data.studentName).toBe('Priya Verma');
      }
    });

    it('rejects missing admissionNo', () => {
      const result = csvStudentRowSchema.safeParse({
        ...validRow,
        admissionNo: '   ',
      });
      expect(result.success).toBe(false);
    });

    it('rejects non-positive or non-integer rollNo', () => {
      expect(
        csvStudentRowSchema.safeParse({ ...validRow, rollNo: 0 }).success
      ).toBe(false);
      expect(
        csvStudentRowSchema.safeParse({ ...validRow, rollNo: -5 }).success
      ).toBe(false);
      expect(
        csvStudentRowSchema.safeParse({ ...validRow, rollNo: 1.5 }).success
      ).toBe(false);
      expect(
        csvStudentRowSchema.safeParse({ ...validRow, rollNo: 'abc' }).success
      ).toBe(false);
    });

    it('rejects parentPhone shorter than 7 chars or longer than 20 chars', () => {
      expect(
        csvStudentRowSchema.safeParse({ ...validRow, parentPhone: '123456' })
          .success
      ).toBe(false);
      expect(
        csvStudentRowSchema.safeParse({
          ...validRow,
          parentPhone: '1'.repeat(21),
        }).success
      ).toBe(false);
    });
  });

  describe('attendanceUpsertSchema', () => {
    const validAttendance = {
      classId: VALID_UUID_1,
      date: '2026-03-15',
      entries: [
        { studentId: VALID_UUID_2, status: 'PRESENT' as const },
        { studentId: VALID_UUID_3, status: 'ABSENT' as const },
      ],
    };

    it('accepts valid attendance payload', () => {
      const result = attendanceUpsertSchema.safeParse(validAttendance);
      expect(result.success).toBe(true);
    });

    it('rejects invalid classId UUID', () => {
      const result = attendanceUpsertSchema.safeParse({
        ...validAttendance,
        classId: 'not-a-uuid',
      });
      expect(result.success).toBe(false);
    });

    it('rejects invalid date format', () => {
      expect(
        attendanceUpsertSchema.safeParse({
          ...validAttendance,
          date: '15-03-2026',
        }).success
      ).toBe(false);
      expect(
        attendanceUpsertSchema.safeParse({
          ...validAttendance,
          date: '2026/03/15',
        }).success
      ).toBe(false);
    });

    it('rejects empty entries array', () => {
      const result = attendanceUpsertSchema.safeParse({
        ...validAttendance,
        entries: [],
      });
      expect(result.success).toBe(false);
    });

    it('rejects invalid attendance status', () => {
      const result = attendanceUpsertSchema.safeParse({
        ...validAttendance,
        entries: [{ studentId: VALID_UUID_2, status: 'LATE' }],
      });
      expect(result.success).toBe(false);
    });
  });

  describe('createExamSchema & publishExamSchema', () => {
    it('accepts valid createExamSchema payload', () => {
      const result = createExamSchema.safeParse({
        name: 'Final Term Examination',
        academicYear: '2025-2026',
      });
      expect(result.success).toBe(true);
    });

    it('rejects short academicYear or empty exam name', () => {
      expect(
        createExamSchema.safeParse({ name: '', academicYear: '2025-2026' })
          .success
      ).toBe(false);
      expect(
        createExamSchema.safeParse({ name: 'Mid Term', academicYear: '25' })
          .success
      ).toBe(false);
    });

    it('accepts valid publishExamSchema payload and rejects invalid UUID', () => {
      expect(
        publishExamSchema.safeParse({
          examId: VALID_UUID_1,
          isPublished: true,
        }).success
      ).toBe(true);
      expect(
        publishExamSchema.safeParse({
          examId: 'invalid-id',
          isPublished: true,
        }).success
      ).toBe(false);
    });
  });

  describe('marksUpsertSchema', () => {
    const validMarks = {
      examId: VALID_UUID_1,
      classId: VALID_UUID_2,
      entries: [
        {
          studentId: VALID_UUID_3,
          subjectId: VALID_UUID_1,
          marksObtained: 92,
          maxMarks: 100,
          remarks: 'Excellent',
        },
      ],
    };

    it('accepts valid marks payload', () => {
      const result = marksUpsertSchema.safeParse(validMarks);
      expect(result.success).toBe(true);
    });

    it('accepts optional/nullable remarks', () => {
      const result = marksUpsertSchema.safeParse({
        ...validMarks,
        entries: [
          {
            studentId: VALID_UUID_3,
            subjectId: VALID_UUID_1,
            marksObtained: 0,
            maxMarks: 100,
            remarks: null,
          },
        ],
      });
      expect(result.success).toBe(true);
    });

    it('rejects negative marksObtained', () => {
      const result = marksUpsertSchema.safeParse({
        ...validMarks,
        entries: [
          {
            studentId: VALID_UUID_3,
            subjectId: VALID_UUID_1,
            marksObtained: -1,
            maxMarks: 100,
          },
        ],
      });
      expect(result.success).toBe(false);
    });

    it('rejects non-positive maxMarks', () => {
      const result = marksUpsertSchema.safeParse({
        ...validMarks,
        entries: [
          {
            studentId: VALID_UUID_3,
            subjectId: VALID_UUID_1,
            marksObtained: 50,
            maxMarks: 0,
          },
        ],
      });
      expect(result.success).toBe(false);
    });

    it('rejects empty entries array', () => {
      const result = marksUpsertSchema.safeParse({
        ...validMarks,
        entries: [],
      });
      expect(result.success).toBe(false);
    });
  });

  describe('createNoticeSchema', () => {
    it('accepts valid notice with optional targetClassId', () => {
      expect(
        createNoticeSchema.safeParse({
          title: 'PTM Scheduled',
          body: 'Parent-Teacher Meeting will be held on Saturday at 10 AM.',
        }).success
      ).toBe(true);

      expect(
        createNoticeSchema.safeParse({
          title: 'Class 6 Picnic',
          body: 'Consent forms due by Friday.',
          targetClassId: VALID_UUID_1,
        }).success
      ).toBe(true);

      expect(
        createNoticeSchema.safeParse({
          title: 'Holiday Notice',
          body: 'School closed tomorrow.',
          targetClassId: null,
        }).success
      ).toBe(true);
    });

    it('rejects empty title or body', () => {
      expect(
        createNoticeSchema.safeParse({
          title: '   ',
          body: 'Valid body',
        }).success
      ).toBe(false);

      expect(
        createNoticeSchema.safeParse({
          title: 'Valid title',
          body: '',
        }).success
      ).toBe(false);
    });

    it('rejects invalid targetClassId UUID or overly long title/body', () => {
      expect(
        createNoticeSchema.safeParse({
          title: 'Valid',
          body: 'Valid',
          targetClassId: 'bad-uuid',
        }).success
      ).toBe(false);

      expect(
        createNoticeSchema.safeParse({
          title: 'A'.repeat(201),
          body: 'Valid',
        }).success
      ).toBe(false);

      expect(
        createNoticeSchema.safeParse({
          title: 'Valid',
          body: 'B'.repeat(4001),
        }).success
      ).toBe(false);
    });

    it('accepts v2 priority and audience targeting fields', () => {
      expect(
        createNoticeSchema.safeParse({
          title: 'Staff Briefing',
          body: 'Meeting at 3 PM.',
          priority: 'URGENT',
          audience: 'STAFF_ONLY',
        }).success
      ).toBe(true);

      expect(
        createNoticeSchema.safeParse({
          title: 'Parent Alert',
          body: 'Please visit the office.',
          priority: 'IMPORTANT',
          audience: 'SPECIFIC_PARENT',
          targetUserId: VALID_UUID_2,
        }).success
      ).toBe(true);

      expect(
        createNoticeSchema.safeParse({
          title: 'Bad Priority',
          body: 'Body',
          priority: 'CRITICAL',
        }).success
      ).toBe(false);
    });
  });

  describe('studentRusticationSchema', () => {
    it('accepts TEMPORARY, PERMANENT, and REINSTATE modes', () => {
      expect(
        studentRusticationSchema.safeParse({
          mode: 'TEMPORARY',
          from: '2026-12-31',
          to: '2027-01-05',
          reason: 'Misconduct',
        }).success
      ).toBe(true);
      expect(
        studentRusticationSchema.safeParse({ mode: 'PERMANENT', reason: 'Expelled' }).success
      ).toBe(true);
      expect(studentRusticationSchema.safeParse({ mode: 'REINSTATE' }).success).toBe(true);
    });

    it('rejects invalid mode and malformed dates', () => {
      expect(studentRusticationSchema.safeParse({ mode: 'EXPEL' }).success).toBe(false);
      expect(
        studentRusticationSchema.safeParse({
          mode: 'TEMPORARY',
          from: '31-12-2026',
          to: '2027-01-05',
        }).success
      ).toBe(false);
      expect(
        studentRusticationSchema.safeParse({
          mode: 'PERMANENT',
          reason: 'x'.repeat(501),
        }).success
      ).toBe(false);
    });
  });

  describe('staffDisciplineSchema', () => {
    it('accepts SUSPEND, DISMISS, and REINSTATE modes', () => {
      expect(
        staffDisciplineSchema.safeParse({
          mode: 'SUSPEND',
          from: '2027-01-01',
          to: '2027-01-03',
          reason: 'Pending inquiry',
        }).success
      ).toBe(true);
      expect(
        staffDisciplineSchema.safeParse({ mode: 'DISMISS', reason: 'Terminated' }).success
      ).toBe(true);
      expect(staffDisciplineSchema.safeParse({ mode: 'REINSTATE' }).success).toBe(true);
    });

    it('rejects invalid mode and bad date format', () => {
      expect(staffDisciplineSchema.safeParse({ mode: 'FIRE' }).success).toBe(false);
      expect(
        staffDisciplineSchema.safeParse({ mode: 'SUSPEND', from: '2027/01/01', to: '2027-01-03' }).success
      ).toBe(false);
    });
  });

  describe('createPraiseSchema', () => {
    it('requires studentId for STUDENT and userId for TEACHER', () => {
      expect(
        createPraiseSchema.safeParse({
          recipientType: 'STUDENT',
          studentId: VALID_UUID_1,
          title: 'Best Attendance',
          message: 'Great job!',
        }).success
      ).toBe(true);
      expect(
        createPraiseSchema.safeParse({
          recipientType: 'TEACHER',
          userId: VALID_UUID_2,
          title: 'Outstanding Teaching',
          message: 'Keep inspiring students.',
        }).success
      ).toBe(true);

      // Mismatched recipient IDs fail refinement
      expect(
        createPraiseSchema.safeParse({
          recipientType: 'STUDENT',
          userId: VALID_UUID_2,
          title: 'Missing studentId',
          message: 'Should fail',
        }).success
      ).toBe(false);
      expect(
        createPraiseSchema.safeParse({
          recipientType: 'TEACHER',
          studentId: VALID_UUID_1,
          title: 'Missing userId',
          message: 'Should fail',
        }).success
      ).toBe(false);
    });

    it('rejects overly short title or message', () => {
      expect(
        createPraiseSchema.safeParse({
          recipientType: 'STUDENT',
          studentId: VALID_UUID_1,
          title: 'A',
          message: 'Valid note',
        }).success
      ).toBe(false);
      expect(
        createPraiseSchema.safeParse({
          recipientType: 'STUDENT',
          studentId: VALID_UUID_1,
          title: 'Valid',
          message: 'X',
        }).success
      ).toBe(false);
    });
  });

  describe('updateNoticeSchema', () => {
    it('accepts partial valid updates and rejects empty objects', () => {
      expect(updateNoticeSchema.safeParse({ title: 'Updated Title' }).success).toBe(true);
      expect(
        updateNoticeSchema.safeParse({ priority: 'URGENT', audience: 'STAFF_ONLY' }).success
      ).toBe(true);
      expect(updateNoticeSchema.safeParse({}).success).toBe(false);
      expect(updateNoticeSchema.safeParse({ title: '   ' }).success).toBe(false);
    });
  });

  describe('createRequestSchema & updateRequestSchema', () => {
    it('validates request creation fields', () => {
      expect(
        createRequestSchema.safeParse({
          category: 'LEAVE',
          subject: 'Medical Leave',
          description: 'Need leave tomorrow for checkup.',
        }).success
      ).toBe(true);
      expect(
        createRequestSchema.safeParse({
          category: 'DOCUMENT_REQUEST',
          subject: 'Bonafide',
          description: 'Please provide certificate.',
          studentId: VALID_UUID_1,
        }).success
      ).toBe(true);

      // Too-short description & invalid category fail
      expect(
        createRequestSchema.safeParse({
          category: 'INVALID',
          subject: 'Test',
          description: 'Valid description',
        }).success
      ).toBe(false);
      expect(
        createRequestSchema.safeParse({
          category: 'COMPLAINT',
          subject: 'Hi',
          description: 'No',
        }).success
      ).toBe(false);
    });

    it('validates request status transitions and reply note', () => {
      expect(
        updateRequestSchema.safeParse({
          status: 'RESOLVED',
          replyNote: 'Completed and sent.',
        }).success
      ).toBe(true);
      expect(updateRequestSchema.safeParse({ status: 'IN_REVIEW' }).success).toBe(true);
      expect(updateRequestSchema.safeParse({ status: 'CLOSED' }).success).toBe(false);
    });
  });

  describe('sendBackExamSchema', () => {
    it('validates examId, literal SEND_BACK action, and non-empty reviewNote', () => {
      expect(
        sendBackExamSchema.safeParse({
          examId: VALID_UUID_1,
          action: 'SEND_BACK',
          reviewNote: 'Missing Class 7 Science marks.',
        }).success
      ).toBe(true);
      expect(
        sendBackExamSchema.safeParse({
          examId: VALID_UUID_1,
          action: 'SEND_BACK',
          reviewNote: ' ',
        }).success
      ).toBe(false);
      expect(
        sendBackExamSchema.safeParse({
          examId: 'not-a-uuid',
          action: 'SEND_BACK',
          reviewNote: 'Valid note',
        }).success
      ).toBe(false);
    });
  });
});
