import { describe, it, expect } from 'vitest';
import {
  loginSchema,
  csvStudentRowSchema,
  attendanceUpsertSchema,
  createExamSchema,
  publishExamSchema,
  marksUpsertSchema,
  createNoticeSchema,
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
  });
});
