import { NextResponse } from 'next/server';

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'JSchool SaaS API',
    version: '2.6.0',
    description:
      'Multi-tenant School Management SaaS API (v2.6) with unified login_code authentication, role-driven dashboards, Principal Control Room (edit/delete notices, unified Requests & Exam Approvals inbox with send-back notes, staff search/filters, staff discipline, student rustication, Quick Praise modal), Redis login & write-endpoint rate limiting, security headers, atomic CSV import with pre-hashed PINs, PIN reset audits, attendance, exams & marks, and PDF/ZIP export.',
  },
  servers: [{ url: '/', description: 'Current server' }],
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
        properties: { error: { type: 'string' } },
        required: ['error'],
      },
      LoginRequest: {
        type: 'object',
        properties: {
          loginCode: { type: 'string', example: 'GSAT01' },
          password: { type: 'string', minLength: 1 },
        },
        required: ['loginCode', 'password'],
      },
      SchoolSettingsPatchRequest: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          address: { type: 'string' },
          academicYear: { type: 'string' },
          enableFeeAlerts: { type: 'boolean' },
          enableOnlineFees: { type: 'boolean' },
          enableTicketing: { type: 'boolean' },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Health check for PostgreSQL and Redis',
        responses: { '200': { description: 'Healthy' }, '503': { description: 'Degraded' } },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Unified login via login_code and password/PIN (rate limited via Redis)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginRequest' },
            },
          },
        },
        responses: {
          '200': { description: 'Authenticated; returns redirectTo, user, school' },
          '401': { description: 'Invalid User ID or PIN/Password' },
          '429': { description: 'Rate limit exceeded (includes Retry-After header)' },
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Current session user, school metadata, and homeRoute',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'Current session' }, '401': { description: 'Unauthorized' } },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Clear session cookie',
        responses: { '200': { description: 'Logged out' } },
      },
    },
    '/api/dashboard': {
      get: {
        tags: ['Dashboard'],
        summary: 'Owner/Clerk school KPIs, unmarked classes, and notices',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
    },
    '/api/dashboard/today-summary': {
      get: {
        tags: ['Dashboard'],
        summary: 'Principal Control Room Today-first KPIs, separate active headcounts, unmarked classes, and draft exams',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
    },
    '/api/dashboard/annual-summary': {
      get: {
        tags: ['Dashboard'],
        summary: 'Principal Control Room Today & YTD attendance, class breakdown, and low-attendance alerts',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
    },
    '/api/staff-attendance': {
      get: {
        tags: ['Staff'],
        summary: 'Fetch daily staff attendance sheet (OWNER/SUPER_ADMIN/CLERK)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
      post: {
        tags: ['Staff'],
        summary: 'Upsert daily staff attendance (CLERK/OWNER/SUPER_ADMIN)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
    },
    '/api/staff/{id}': {
      get: {
        tags: ['Staff'],
        summary: 'Staff detail view with Today & YTD attendance, discipline status, and praise history',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' }, '404': { description: 'Not found' } },
      },
    },
    '/api/staff/{id}/discipline': {
      patch: {
        tags: ['Staff'],
        summary: 'Suspend (date range), permanently dismiss, or reinstate a staff member (SCHOOL_OWNER/SUPER_ADMIN)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' }, '404': { description: 'Not found' } },
      },
    },
    '/api/students/{id}/profile': {
      get: {
        tags: ['Students'],
        summary: 'Read-only Student 360 profile with parent details, Today & YTD attendance, rustication, praises, and marksheets',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' }, '404': { description: 'Not found' } },
      },
    },
    '/api/students/{id}/rusticate': {
      patch: {
        tags: ['Students'],
        summary: 'Temporarily suspend, permanently rusticate, or reinstate a student (SCHOOL_OWNER/SUPER_ADMIN)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' }, '404': { description: 'Not found' } },
      },
    },
    '/api/praises': {
      get: {
        tags: ['Praises'],
        summary: 'Fetch tenant- & ACL-scoped praises (?scope=today in Asia/Kolkata & ?visibility=...)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
      post: {
        tags: ['Praises'],
        summary: 'Create a praise record with explicit visibility (SCHOOL_OWNER/SUPER_ADMIN)',
        security: [{ cookieAuth: [] }],
        responses: { '201': { description: 'Created' }, '400': { description: 'Incompatible visibility' }, '403': { description: 'Forbidden' } },
      },
    },
    '/api/praises/{id}': {
      patch: {
        tags: ['Praises'],
        summary: 'Update visibility or soft-revoke (OWNER only), or increment clap counter (authorized viewer)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'Updated' }, '403': { description: 'Forbidden' }, '404': { description: 'Not found' } },
      },
      delete: {
        tags: ['Praises'],
        summary: 'Delete praise record (SCHOOL_OWNER/SUPER_ADMIN only)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'Deleted' }, '403': { description: 'Forbidden' }, '404': { description: 'Not found' } },
      },
    },
    '/api/clerk/directory': {
      get: {
        tags: ['Clerk'],
        summary: 'Searchable Parent/Student login_code directory with PIN reset audit summary',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
    },
    '/api/clerk/users/{userId}/reset-pin': {
      post: {
        tags: ['Clerk'],
        summary: 'Reset Parent/Student PIN to random 6-digit value, revoke old sessions, log audit',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK (returns newPin once)' }, '403': { description: 'Forbidden' } },
      },
    },
    '/api/parent/children': {
      get: {
        tags: ['Parent'],
        summary: 'List children linked to the authenticated PARENT',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
    },
    '/api/parent/children/{studentId}/dashboard': {
      get: {
        tags: ['Parent'],
        summary: 'Child dashboard payload (attendance, published exam, notices, feature-flagged fee tile)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
    },
    '/api/student/dashboard': {
      get: {
        tags: ['Student'],
        summary: 'Self student dashboard payload (strictly excludes fee status fields)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
    },
    '/api/school/settings': {
      get: {
        tags: ['Owner'],
        summary: 'Get school settings and feature flags (SCHOOL_OWNER/SUPER_ADMIN only)',
        security: [{ cookieAuth: [] }],
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
      patch: {
        tags: ['Owner'],
        summary: 'Update school settings and feature flags (SCHOOL_OWNER/SUPER_ADMIN only)',
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/SchoolSettingsPatchRequest' },
            },
          },
        },
        responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } },
      },
    },
    '/api/staff': {
      get: { tags: ['Owner'], summary: 'List staff accounts', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' } } },
      post: { tags: ['Owner'], summary: 'Create ADMIN_CLERK or TEACHER account', security: [{ cookieAuth: [] }], responses: { '201': { description: 'Created' } } },
      patch: { tags: ['Owner'], summary: 'Update or deactivate staff account', security: [{ cookieAuth: [] }], responses: { '200': { description: 'Updated' } } },
    },
    '/api/students': {
      get: { tags: ['Students'], summary: 'List active students (staff only)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' } } },
    },
    '/api/students/import': {
      post: { tags: ['Students'], summary: 'Bulk CSV/Excel import with atomic login_code and sibling dedupe', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' } } },
    },
    '/api/attendance': {
      get: { tags: ['Attendance'], summary: 'Get attendance sheet (staff only)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' } } },
      post: { tags: ['Attendance'], summary: 'Mark attendance (OWNER/SUPER_ADMIN/assigned TEACHER)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' } } },
    },
    '/api/exams': {
      get: { tags: ['Exams'], summary: 'List exams (unpublished hidden from PARENT/STUDENT; ?includeSummary=true returns marks completion)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' } } },
      post: { tags: ['Exams'], summary: 'Create exam', security: [{ cookieAuth: [] }], responses: { '201': { description: 'Created' } } },
      patch: { tags: ['Exams'], summary: 'Publish/unpublish or SEND_BACK exam with review note (SCHOOL_OWNER/SUPER_ADMIN only)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' }, '403': { description: 'Forbidden' } } },
    },
    '/api/marks': {
      get: { tags: ['Marks'], summary: 'Get marks grid (staff only)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' } } },
      post: { tags: ['Marks'], summary: 'Upsert marks (assigned TEACHER/CLERK/OWNER)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' } } },
    },
    '/api/marks/pdf': {
      get: { tags: ['Marks'], summary: 'Download marksheet PDF or bulk ZIP (RBAC & publish guarded)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'PDF/ZIP' } } },
    },
    '/api/notices': {
      get: { tags: ['Notices'], summary: 'List class- and audience-scoped notices', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' } } },
      post: { tags: ['Notices'], summary: 'Create notice (OWNER all, CLERK INFO/IMPORTANT ALL_SCHOOL/CLASS only)', security: [{ cookieAuth: [] }], responses: { '201': { description: 'Created' } } },
    },
    '/api/notices/{id}': {
      patch: { tags: ['Notices'], summary: 'Edit notice in place (SCHOOL_OWNER/SUPER_ADMIN only; updates updated_at)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'Updated' }, '403': { description: 'Forbidden' }, '404': { description: 'Not found' } } },
      delete: { tags: ['Notices'], summary: 'Delete notice across all dashboards (SCHOOL_OWNER/SUPER_ADMIN only)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'Deleted' }, '403': { description: 'Forbidden' }, '404': { description: 'Not found' } } },
    },
    '/api/requests': {
      get: { tags: ['Requests'], summary: 'List requests/complaints (OWNER all, others own only; scoped by school_id)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' } } },
      post: { tags: ['Requests'], summary: 'Submit a new request/complaint (requires enable_ticketing)', security: [{ cookieAuth: [] }], responses: { '201': { description: 'Created' }, '403': { description: 'Forbidden or disabled' } } },
    },
    '/api/requests/{id}': {
      patch: { tags: ['Requests'], summary: 'Update request status and reply note (SCHOOL_OWNER/SUPER_ADMIN only)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'Updated' }, '403': { description: 'Forbidden' }, '404': { description: 'Not found' } } },
    },
    '/api/classes': {
      get: { tags: ['Classes'], summary: 'List classes and subjects (staff only)', security: [{ cookieAuth: [] }], responses: { '200': { description: 'OK' } } },
    },
    '/api/parent/{shareToken}': {
      get: { tags: ['Legacy'], summary: 'Deprecated share link endpoint (disabled unless ENABLE_LEGACY_SHARE_LINKS=true)', responses: { '404': { description: 'Disabled' } } },
    },
  },
};

export async function GET() {
  return NextResponse.json(openApiSpec);
}
