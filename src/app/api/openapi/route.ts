import { NextResponse } from 'next/server';

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'JSchool SaaS API',
    version: '1.0.0',
    description:
      'Multi-tenant School Management SaaS Phase 1 API specification covering authentication, student CSV/Excel import, attendance, exams & marks, PDF/ZIP marksheet generation, notices, and parent web-link portal.',
  },
  servers: [
    {
      url: '/',
      description: 'Current server',
    },
  ],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'jschool_session',
        description: 'HTTP-only JWT session cookie issued by POST /api/auth/login',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          error: { type: 'string' },
        },
        required: ['error'],
      },
      HealthResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['ok', 'degraded'] },
          db: { type: 'string', enum: ['up', 'down'] },
          redis: { type: 'string', enum: ['up', 'down'] },
          timestamp: { type: 'string', format: 'date-time' },
        },
        required: ['status', 'db', 'redis', 'timestamp'],
      },
      LoginRequest: {
        type: 'object',
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 1 },
        },
        required: ['email', 'password'],
      },
      AttendanceUpsertRequest: {
        type: 'object',
        properties: {
          classId: { type: 'string', format: 'uuid' },
          date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
          entries: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              properties: {
                studentId: { type: 'string', format: 'uuid' },
                status: { type: 'string', enum: ['PRESENT', 'ABSENT', 'LEAVE'] },
              },
              required: ['studentId', 'status'],
            },
          },
        },
        required: ['classId', 'date', 'entries'],
      },
      CreateExamRequest: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1 },
          academicYear: { type: 'string', minLength: 4 },
        },
        required: ['name', 'academicYear'],
      },
      PublishExamRequest: {
        type: 'object',
        properties: {
          examId: { type: 'string', format: 'uuid' },
          isPublished: { type: 'boolean' },
        },
        required: ['examId', 'isPublished'],
      },
      MarksUpsertRequest: {
        type: 'object',
        properties: {
          examId: { type: 'string', format: 'uuid' },
          classId: { type: 'string', format: 'uuid' },
          entries: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              properties: {
                studentId: { type: 'string', format: 'uuid' },
                subjectId: { type: 'string', format: 'uuid' },
                marksObtained: { type: 'number', minimum: 0 },
                maxMarks: { type: 'number', exclusiveMinimum: 0 },
                remarks: { type: 'string', maxLength: 255, nullable: true },
              },
              required: ['studentId', 'subjectId', 'marksObtained', 'maxMarks'],
            },
          },
        },
        required: ['examId', 'classId', 'entries'],
      },
      CreateNoticeRequest: {
        type: 'object',
        properties: {
          title: { type: 'string', minLength: 1, maxLength: 200 },
          body: { type: 'string', minLength: 1, maxLength: 4000 },
          targetClassId: { type: 'string', format: 'uuid', nullable: true },
        },
        required: ['title', 'body'],
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Health check for PostgreSQL and Redis',
        responses: {
          '200': {
            description: 'Service is healthy',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/HealthResponse' },
              },
            },
          },
          '503': {
            description: 'Database or Redis is degraded',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/HealthResponse' },
              },
            },
          },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate staff user and set session cookie',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginRequest' },
            },
          },
        },
        responses: {
          '200': { description: 'Authenticated user and school metadata' },
          '400': { description: 'Validation error' },
          '401': { description: 'Invalid credentials or inactive account' },
        },
      },
    },
    '/api/dashboard': {
      get: {
        tags: ['Dashboard'],
        summary: 'Fetch school KPIs, unmarked classes, and recent notices',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': { description: 'Dashboard summary payload' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/api/students': {
      get: {
        tags: ['Students'],
        summary: 'List active students for the authenticated school',
        security: [{ cookieAuth: [] }],
        parameters: [
          {
            name: 'classId',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'uuid' },
          },
          {
            name: 'search',
            in: 'query',
            required: false,
            schema: { type: 'string' },
          },
        ],
        responses: {
          '200': { description: 'Array of students with class info' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/api/students/import': {
      post: {
        tags: ['Students'],
        summary: 'Bulk import students from CSV, Excel (.xlsx/.xls), or JSON rows',
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: {
                  file: { type: 'string', format: 'binary' },
                },
                required: ['file'],
              },
            },
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  rows: { type: 'array', items: { type: 'object' } },
                },
                required: ['rows'],
              },
            },
          },
        },
        responses: {
          '200': { description: 'Import summary with importedCount, failedCount, and errorsCsv' },
          '400': { description: 'Missing file or invalid payload' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (requires SCHOOL_OWNER, ADMIN_CLERK, or SUPER_ADMIN)' },
        },
      },
    },
    '/api/attendance': {
      get: {
        tags: ['Attendance'],
        summary: 'Get attendance sheet for a class and date',
        security: [{ cookieAuth: [] }],
        parameters: [
          {
            name: 'classId',
            in: 'query',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          },
          {
            name: 'date',
            in: 'query',
            required: true,
            schema: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
          },
        ],
        responses: {
          '200': { description: 'Class roster with attendance statuses' },
          '400': { description: 'Invalid query parameters' },
          '401': { description: 'Unauthorized' },
          '404': { description: 'Class not found' },
        },
      },
      post: {
        tags: ['Attendance'],
        summary: 'Upsert daily attendance entries for a class',
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AttendanceUpsertRequest' },
            },
          },
        },
        responses: {
          '200': { description: 'Attendance saved' },
          '400': { description: 'Validation error' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden or student/class mismatch' },
          '404': { description: 'Class not found' },
        },
      },
    },
    '/api/exams': {
      get: {
        tags: ['Exams'],
        summary: 'List exams for the authenticated school',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': { description: 'List of exams' },
          '401': { description: 'Unauthorized' },
        },
      },
      post: {
        tags: ['Exams'],
        summary: 'Create a new exam',
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateExamRequest' },
            },
          },
        },
        responses: {
          '201': { description: 'Exam created' },
          '400': { description: 'Validation error' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (requires SCHOOL_OWNER, ADMIN_CLERK, or SUPER_ADMIN)' },
        },
      },
      patch: {
        tags: ['Exams'],
        summary: 'Publish or unpublish an exam',
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/PublishExamRequest' },
            },
          },
        },
        responses: {
          '200': { description: 'Exam updated' },
          '400': { description: 'Validation error' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (requires SCHOOL_OWNER, ADMIN_CLERK, or SUPER_ADMIN)' },
          '404': { description: 'Exam not found' },
        },
      },
    },
    '/api/marks': {
      get: {
        tags: ['Marks'],
        summary: 'Get students, subjects, and marks for an exam and class',
        security: [{ cookieAuth: [] }],
        parameters: [
          {
            name: 'examId',
            in: 'query',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          },
          {
            name: 'classId',
            in: 'query',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          },
        ],
        responses: {
          '200': { description: 'Marks grid data' },
          '400': { description: 'examId and classId are required' },
          '401': { description: 'Unauthorized' },
          '404': { description: 'Exam or class not found' },
        },
      },
      post: {
        tags: ['Marks'],
        summary: 'Upsert marks for students in an exam and class',
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/MarksUpsertRequest' },
            },
          },
        },
        responses: {
          '200': { description: 'Marks saved' },
          '400': { description: 'Validation error' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden or invalid student/class' },
          '404': { description: 'Exam or class not found' },
        },
      },
    },
    '/api/marks/pdf': {
      get: {
        tags: ['Marks'],
        summary: 'Download a single student marksheet PDF or bulk class ZIP archive',
        security: [{ cookieAuth: [] }],
        parameters: [
          {
            name: 'examId',
            in: 'query',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          },
          {
            name: 'studentId',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'uuid' },
          },
          {
            name: 'classId',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'uuid' },
          },
          {
            name: 'bulk',
            in: 'query',
            required: false,
            schema: { type: 'boolean' },
          },
        ],
        responses: {
          '200': {
            description: 'PDF marksheet or ZIP archive of PDFs',
            content: {
              'application/pdf': {
                schema: { type: 'string', format: 'binary' },
              },
              'application/zip': {
                schema: { type: 'string', format: 'binary' },
              },
            },
          },
          '400': { description: 'Missing required parameters' },
          '401': { description: 'Unauthorized' },
          '404': { description: 'School, exam, or student not found' },
        },
      },
    },
    '/api/notices': {
      get: {
        tags: ['Notices'],
        summary: 'List notices for the authenticated school',
        security: [{ cookieAuth: [] }],
        responses: {
          '200': { description: 'List of notices' },
          '401': { description: 'Unauthorized' },
        },
      },
      post: {
        tags: ['Notices'],
        summary: 'Create a school-wide or class-targeted notice',
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateNoticeRequest' },
            },
          },
        },
        responses: {
          '201': { description: 'Notice created' },
          '400': { description: 'Validation error' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Target class not found' },
        },
      },
    },
    '/api/parent/{shareToken}': {
      get: {
        tags: ['Parent Portal'],
        summary: 'Public parent portal payload for a student shareToken',
        parameters: [
          {
            name: 'shareToken',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          '200': {
            description: 'Student attendance summary, latest published exam marks, and notices',
          },
          '400': { description: 'Missing shareToken' },
          '404': { description: 'Student link not found or inactive' },
        },
      },
    },
  },
};

export async function GET() {
  return NextResponse.json(openApiSpec);
}
