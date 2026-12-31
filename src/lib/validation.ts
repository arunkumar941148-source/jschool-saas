import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const csvStudentRowSchema = z.object({
  admissionNo: z.string().trim().min(1, 'Admission No is required'),
  rollNo: z.coerce.number().int().positive('Roll No must be a positive integer'),
  studentName: z.string().trim().min(1, 'Student Name is required'),
  className: z.string().trim().min(1, 'Class is required'),
  section: z.string().trim().min(1, 'Section is required'),
  parentName: z.string().trim().min(1, 'Parent Name is required'),
  parentPhone: z
    .string()
    .trim()
    .min(7, 'Parent Phone must be at least 7 digits')
    .max(20, 'Parent Phone is too long'),
});

export const attendanceUpsertSchema = z.object({
  classId: z.string().uuid('Valid classId is required'),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  entries: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        status: z.enum(['PRESENT', 'ABSENT', 'LEAVE']),
      })
    )
    .min(1, 'At least one attendance entry is required'),
});

export const createExamSchema = z.object({
  name: z.string().trim().min(1, 'Exam name is required'),
  academicYear: z.string().trim().min(4, 'Academic year is required'),
});

export const publishExamSchema = z.object({
  examId: z.string().uuid('Valid examId is required'),
  isPublished: z.boolean(),
});

export const marksUpsertSchema = z.object({
  examId: z.string().uuid('Valid examId is required'),
  classId: z.string().uuid('Valid classId is required'),
  entries: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        subjectId: z.string().uuid(),
        marksObtained: z.number().min(0, 'Marks cannot be negative'),
        maxMarks: z.number().positive('Max marks must be positive'),
        remarks: z.string().max(255).optional().nullable(),
      })
    )
    .min(1, 'At least one mark entry is required'),
});

export const createNoticeSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  body: z.string().trim().min(1, 'Body is required').max(4000),
  targetClassId: z.string().uuid().optional().nullable(),
});
