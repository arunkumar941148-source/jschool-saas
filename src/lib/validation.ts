import { z } from 'zod';

export const loginSchema = z.object({
  loginCode: z
    .string()
    .trim()
    .min(1, 'User ID is required')
    .max(32, 'User ID is too long'),
  password: z.string().min(1, 'PIN / Password is required'),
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
  targetStudentId: z.string().uuid().optional().nullable(),
  targetUserId: z.string().uuid().optional().nullable(),
  category: z.enum(['ROUTINE', 'EXECUTIVE']).optional(),
  priority: z.enum(['INFO', 'IMPORTANT', 'URGENT']).optional(),
  audience: z
    .enum([
      'ALL_SCHOOL',
      'SPECIFIC_CLASS',
      'STAFF_ONLY',
      'SPECIFIC_STUDENT',
      'SPECIFIC_PARENT',
    ])
    .optional(),
});

export const resetPinSchema = z.object({
  reason: z.string().trim().max(255).optional(),
});

export const updateSchoolSettingsSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    address: z.string().trim().min(3).max(300).optional(),
    academicYear: z.string().trim().min(4).max(20).optional(),
    enableFeeAlerts: z.boolean().optional(),
    enableOnlineFees: z.boolean().optional(),
    enableTicketing: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one setting field is required',
  });

export const createStaffSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  phone: z.string().trim().min(7).max(20).optional().nullable(),
  email: z.string().email().optional().nullable(),
  role: z.enum(['ADMIN_CLERK', 'TEACHER']),
  password: z
    .string()
    .min(8, 'Staff password must be at least 8 characters')
    .max(128),
});

export const updateStaffSchema = z.object({
  userId: z.string().uuid('Valid userId is required'),
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(7).max(20).optional().nullable(),
  role: z.enum(['ADMIN_CLERK', 'TEACHER']).optional(),
  isActive: z.boolean().optional(),
});

export const staffAttendanceUpsertSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  entries: z
    .array(
      z.object({
        userId: z.string().uuid('Valid userId is required'),
        status: z.enum(['PRESENT', 'ABSENT', 'LEAVE']),
      })
    )
    .min(1, 'At least one staff attendance entry is required'),
});

export const studentRusticationSchema = z.object({
  mode: z.enum(['TEMPORARY', 'PERMANENT', 'REINSTATE']),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date must be YYYY-MM-DD')
    .optional()
    .nullable(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'End date must be YYYY-MM-DD')
    .optional()
    .nullable(),
  reason: z.string().trim().max(500).optional().nullable(),
});

export const staffDisciplineSchema = z.object({
  mode: z.enum(['SUSPEND', 'DISMISS', 'REINSTATE']),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date must be YYYY-MM-DD')
    .optional()
    .nullable(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'End date must be YYYY-MM-DD')
    .optional()
    .nullable(),
  reason: z.string().trim().max(500).optional().nullable(),
});

export const praiseVisibilityEnum = z.enum([
  'PRIVATE',
  'PARENT_SCOPED',
  'STAFF_WALL',
  'CAMPUS_WALL',
  'HALL_OF_FAME',
]);

export const createPraiseSchema = z
  .object({
    recipientType: z.enum(['STUDENT', 'TEACHER']),
    studentId: z.string().uuid().optional().nullable(),
    userId: z.string().uuid().optional().nullable(),
    visibility: praiseVisibilityEnum.optional(),
    title: z.string().trim().min(2, 'Title is required').max(120),
    message: z.string().trim().min(2, 'Message is required').max(1000),
  })
  .refine(
    (data) =>
      (data.recipientType === 'STUDENT' && Boolean(data.studentId)) ||
      (data.recipientType === 'TEACHER' && Boolean(data.userId)),
    {
      message:
        'studentId is required for STUDENT praise and userId is required for TEACHER praise',
    }
  );

export const updatePraiseSchema = z
  .object({
    visibility: praiseVisibilityEnum.optional(),
    revoked: z.boolean().optional(),
    action: z.literal('CLAP').optional(),
  })
  .refine(
    (data) =>
      data.visibility !== undefined ||
      data.revoked !== undefined ||
      data.action === 'CLAP',
    {
      message: 'Provide visibility, revoked flag, or CLAP action.',
    }
  );

export const updateNoticeSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(200).optional(),
    body: z.string().trim().min(1, 'Body is required').max(4000).optional(),
    priority: z.enum(['INFO', 'IMPORTANT', 'URGENT']).optional(),
    audience: z
      .enum([
        'ALL_SCHOOL',
        'SPECIFIC_CLASS',
        'STAFF_ONLY',
        'SPECIFIC_STUDENT',
        'SPECIFIC_PARENT',
      ])
      .optional(),
    targetClassId: z.string().uuid().optional().nullable(),
    targetStudentId: z.string().uuid().optional().nullable(),
    targetUserId: z.string().uuid().optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a notice',
  });

export const createRequestSchema = z.object({
  category: z.enum([
    'LEAVE',
    'COMPLAINT',
    'SUGGESTION',
    'DOCUMENT_REQUEST',
    'OTHER',
  ]),
  subject: z.string().trim().min(2, 'Subject is required').max(200),
  description: z.string().trim().min(5, 'Description is required').max(4000),
  studentId: z.string().uuid().optional().nullable(),
});

export const updateRequestSchema = z.object({
  status: z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED']).optional(),
  replyNote: z.string().trim().max(4000).optional().nullable(),
});

export const sendBackExamSchema = z.object({
  examId: z.string().uuid('Invalid examId'),
  action: z.literal('SEND_BACK'),
  reviewNote: z
    .string()
    .trim()
    .min(2, 'Please provide a short note for the clerk.')
    .max(1000),
});

export const permanentClassAssignmentSchema = z.object({
  classId: z.string().uuid('Valid classId is required'),
  teacherId: z.string().uuid('Valid teacherId is required'),
  forceReassign: z.boolean().optional().default(false),
});

export const actingClassAssignmentSchema = z
  .object({
    classId: z.string().uuid('Valid classId is required'),
    teacherId: z.string().uuid('Valid teacherId is required'),
    fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'fromDate must be YYYY-MM-DD'),
    toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'toDate must be YYYY-MM-DD'),
    replaceExisting: z.boolean().optional().default(false),
  })
  .refine((data) => data.toDate >= data.fromDate, {
    message: 'toDate must be on or after fromDate',
    path: ['toDate'],
  });

export const subjectMappingSchema = z.object({
  teacherId: z.string().uuid('Valid teacherId is required'),
  classId: z.string().uuid('Valid classId is required'),
  subjectId: z.string().uuid('Valid subjectId is required'),
});

