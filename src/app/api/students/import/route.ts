import { NextRequest, NextResponse } from 'next/server';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import crypto from 'crypto';
import { UserRole } from '@prisma/client';
import { hashPassword, requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { csvStudentRowSchema } from '@/lib/validation';
import { bulkImportQueue } from '@/lib/queue';
import {
  allocateNextLoginCode,
  generateRandomPin,
  normalizeParentPhone,
} from '@/lib/codes';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rateLimit';

const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_IMPORT_ROWS = 2000;
const MAX_PENDING_IMPORT_JOBS = 50;
const ALLOWED_IMPORT_EXTENSIONS = ['.csv', '.xlsx', '.xls'];

function neutralizeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

interface RawCsvRow {
  [key: string]: unknown;
}

function normalizeRow(raw: RawCsvRow) {
  const get = (...keys: string[]) => {
    for (const k of keys) {
      const found = Object.keys(raw).find(
        (rk) => rk.trim().toLowerCase() === k.toLowerCase()
      );
      if (found && raw[found] !== undefined && raw[found] !== null) {
        return String(raw[found]).trim();
      }
    }
    return '';
  };

  return {
    admissionNo: get('Admission No', 'admission_no', 'admissionNo'),
    rollNo: get('Roll No', 'roll_no', 'rollNo'),
    studentName: get('Student Name', 'full_name', 'studentName', 'Name'),
    className: get('Class', 'class_name', 'className'),
    section: get('Section', 'section'),
    parentName: get('Parent Name', 'parent_name', 'parentName'),
    parentPhone: get('Parent Phone', 'parent_phone', 'parentPhone'),
  };
}

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
  ]);
  if (errorResponse) return errorResponse;

  const limit = await checkRateLimit(
    `students-import:${user.schoolId}:${user.userId}`,
    10,
    60
  );
  if (!limit.allowed) {
    return rateLimitExceededResponse(
      limit.retryAfterSeconds,
      'Too many import requests. Please wait a minute before uploading again.'
    );
  }

  try {
    let rawRows: RawCsvRow[] = [];
    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
      }

      if (file.size > MAX_IMPORT_FILE_BYTES) {
        return NextResponse.json(
          { error: 'Import file exceeds maximum allowed size (5 MB).' },
          { status: 400 }
        );
      }

      const fileName = file.name.toLowerCase();
      if (!ALLOWED_IMPORT_EXTENSIONS.some((ext) => fileName.endsWith(ext))) {
        return NextResponse.json(
          { error: 'Unsupported file type. Upload a .csv, .xlsx, or .xls file.' },
          { status: 400 }
        );
      }

      if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const firstSheet = workbook.SheetNames[0];
        if (!firstSheet) {
          return NextResponse.json(
            { error: 'Workbook contains no sheets' },
            { status: 400 }
          );
        }
        rawRows = XLSX.utils.sheet_to_json<RawCsvRow>(
          workbook.Sheets[firstSheet]
        );
      } else {
        const text = await file.text();
        const parsed = Papa.parse<RawCsvRow>(text, {
          header: true,
          skipEmptyLines: true,
        });
        rawRows = parsed.data;
      }
    } else {
      let body: { rows?: unknown } | null = null;
      try {
        body = (await req.json()) as { rows?: unknown };
      } catch {
        return NextResponse.json(
          { error: 'Invalid JSON body' },
          { status: 400 }
        );
      }
      if (Array.isArray(body?.rows)) {
        rawRows = body.rows as RawCsvRow[];
      } else {
        return NextResponse.json(
          { error: 'Invalid import payload' },
          { status: 400 }
        );
      }
    }

    if (rawRows.length === 0) {
      return NextResponse.json(
        { error: 'Uploaded file contains no data rows' },
        { status: 400 }
      );
    }

    if (rawRows.length > MAX_IMPORT_ROWS) {
      return NextResponse.json(
        {
          error: `Import exceeds maximum row limit (${MAX_IMPORT_ROWS} rows per upload).`,
        },
        { status: 400 }
      );
    }

    const school = await prisma.school.findUnique({
      where: { id: user.schoolId },
      select: { id: true, code: true },
    });
    if (!school) {
      return NextResponse.json({ error: 'School not found' }, { status: 404 });
    }

    const existingStudents = await prisma.student.findMany({
      where: { school_id: user.schoolId },
      select: { admission_no: true },
    });
    const existingAdmSet = new Set(
      existingStudents.map((s) => s.admission_no.toLowerCase())
    );
    const seenInFile = new Set<string>();

    const validRows: Array<{
      admissionNo: string;
      rollNo: number;
      studentName: string;
      className: string;
      section: string;
      parentName: string;
      parentPhone: string;
    }> = [];

    const failedRows: Array<{
      rowNumber: number;
      admissionNo: string;
      studentName: string;
      reason: string;
    }> = [];

    const warnings: Array<{
      admissionNo: string;
      message: string;
    }> = [];

    rawRows.forEach((raw, idx) => {
      const normalized = normalizeRow(raw);
      const result = csvStudentRowSchema.safeParse(normalized);
      if (!result.success) {
        failedRows.push({
          rowNumber: idx + 2,
          admissionNo: normalized.admissionNo,
          studentName: normalized.studentName,
          reason: result.error.issues.map((i) => i.message).join('; '),
        });
        return;
      }

      const admLower = result.data.admissionNo.toLowerCase();
      if (existingAdmSet.has(admLower) || seenInFile.has(admLower)) {
        failedRows.push({
          rowNumber: idx + 2,
          admissionNo: result.data.admissionNo,
          studentName: result.data.studentName,
          reason: 'Duplicate Admission No',
        });
        return;
      }

      seenInFile.add(admLower);
      validRows.push(result.data);
    });

    let queued = false;
    let importedCount = 0;
    const credentials: Array<{
      admissionNo: string;
      studentName: string;
      studentLoginCode: string;
      studentPin: string;
      parentLoginCode: string;
      parentPin: string | null; // null if linked to an existing parent
      linkedExistingParent: boolean;
    }> = [];

    if (validRows.length > 100) {
      const [waitingCount, activeCount] = await Promise.all([
        bulkImportQueue.getWaitingCount(),
        bulkImportQueue.getActiveCount(),
      ]);
      if (waitingCount + activeCount >= MAX_PENDING_IMPORT_JOBS) {
        return rateLimitExceededResponse(
          60,
          'Bulk import queue is currently full. Please retry shortly.'
        );
      }
      await bulkImportQueue.add('import-students', {
        schoolId: user.schoolId,
        rows: validRows,
      });
      queued = true;
      importedCount = validRows.length;
    } else if (validRows.length > 0) {
      // Pre-compute bcrypt hashes outside the DB transaction so Postgres
      // connections are never held open during CPU-heavy password hashing.
      const existingParentsSnapshot = await prisma.user.findMany({
        where: { school_id: user.schoolId, role: UserRole.PARENT },
        select: { phone: true },
      });
      const knownParentPhones = new Set(
        existingParentsSnapshot
          .filter((p) => Boolean(p.phone))
          .map((p) => normalizeParentPhone(p.phone!))
      );

      const preparedStudentCreds = new Map<
        string,
        { pin: string; hash: string }
      >();
      const preparedParentCredsByPhone = new Map<
        string,
        { pin: string; hash: string }
      >();

      for (const row of validRows) {
        const studentPin = generateRandomPin();
        const studentHash = await hashPassword(studentPin);
        preparedStudentCreds.set(row.admissionNo, {
          pin: studentPin,
          hash: studentHash,
        });

        const normalizedPhone = normalizeParentPhone(row.parentPhone);
        if (
          !knownParentPhones.has(normalizedPhone) &&
          !preparedParentCredsByPhone.has(normalizedPhone)
        ) {
          const parentPin = generateRandomPin();
          const parentHash = await hashPassword(parentPin);
          preparedParentCredsByPhone.set(normalizedPhone, {
            pin: parentPin,
            hash: parentHash,
          });
        }
      }

      await prisma.$transaction(async (tx) => {
        const classCache = new Map<string, string>();
        const existingClasses = await tx.class.findMany({
          where: { school_id: user.schoolId },
        });
        for (const c of existingClasses) {
          classCache.set(
            `${c.name.toLowerCase()}::${c.section.toLowerCase()}`,
            c.id
          );
        }

        // Re-read existing parents inside the transaction for race-free sibling dedup
        const existingParents = await tx.user.findMany({
          where: { school_id: user.schoolId, role: UserRole.PARENT },
          select: { id: true, login_code: true, full_name: true, phone: true },
        });
        const parentByPhone = new Map<
          string,
          { id: string; loginCode: string; fullName: string }
        >();
        for (const p of existingParents) {
          if (p.phone) {
            parentByPhone.set(normalizeParentPhone(p.phone), {
              id: p.id,
              loginCode: p.login_code,
              fullName: p.full_name,
            });
          }
        }

        for (const row of validRows) {
          const key = `${row.className.toLowerCase()}::${row.section.toLowerCase()}`;
          let classId = classCache.get(key);
          if (!classId) {
            const createdClass = await tx.class.create({
              data: {
                school_id: user.schoolId,
                name: row.className,
                section: row.section,
              },
            });
            classId = createdClass.id;
            classCache.set(key, classId);
          }

          // 1. Atomic student login_code using pre-hashed 6-digit PIN
          const studentLoginCode = await allocateNextLoginCode(
            tx,
            user.schoolId,
            school.code,
            UserRole.STUDENT
          );
          const studentCred = preparedStudentCreds.get(row.admissionNo)!;
          const studentPin = studentCred.pin;
          const studentPasswordHash = studentCred.hash;

          const studentUser = await tx.user.create({
            data: {
              school_id: user.schoolId,
              login_code: studentLoginCode,
              full_name: row.studentName,
              email: null,
              phone: row.parentPhone,
              password_hash: studentPasswordHash,
              role: UserRole.STUDENT,
            },
          });

          // 2. Sibling deduplication: match existing PARENT by normalized phone
          const normalizedPhone = normalizeParentPhone(row.parentPhone);
          let parentRecord = parentByPhone.get(normalizedPhone);
          let parentPin: string | null = null;
          let linkedExistingParent = false;

          if (parentRecord) {
            linkedExistingParent = true;
            if (
              parentRecord.fullName.trim().toLowerCase() !==
              row.parentName.trim().toLowerCase()
            ) {
              warnings.push({
                admissionNo: row.admissionNo,
                message: `Phone matched existing parent ${parentRecord.loginCode} (${parentRecord.fullName}) while CSV listed "${row.parentName}".`,
              });
            }
          } else {
            const parentLoginCode = await allocateNextLoginCode(
              tx,
              user.schoolId,
              school.code,
              UserRole.PARENT
            );
            const preparedParent =
              preparedParentCredsByPhone.get(normalizedPhone);
            parentPin = preparedParent?.pin ?? generateRandomPin();
            const parentPasswordHash =
              preparedParent?.hash ?? (await hashPassword(parentPin));

            const createdParent = await tx.user.create({
              data: {
                school_id: user.schoolId,
                login_code: parentLoginCode,
                full_name: row.parentName,
                email: null,
                phone: row.parentPhone,
                password_hash: parentPasswordHash,
                role: UserRole.PARENT,
              },
            });
            parentRecord = {
              id: createdParent.id,
              loginCode: createdParent.login_code,
              fullName: createdParent.full_name,
            };
            parentByPhone.set(normalizedPhone, parentRecord);
          }

          // 3. Create Student linked to student user & ParentStudent link
          const student = await tx.student.create({
            data: {
              school_id: user.schoolId,
              class_id: classId,
              user_id: studentUser.id,
              admission_no: row.admissionNo,
              roll_no: row.rollNo,
              full_name: row.studentName,
              parent_name: row.parentName,
              parent_phone: row.parentPhone,
              share_token: crypto.randomBytes(12).toString('hex'),
            },
          });

          await tx.parentStudent.create({
            data: {
              school_id: user.schoolId,
              parent_user_id: parentRecord.id,
              student_id: student.id,
            },
          });

          credentials.push({
            admissionNo: row.admissionNo,
            studentName: row.studentName,
            studentLoginCode,
            studentPin,
            parentLoginCode: parentRecord.loginCode,
            parentPin,
            linkedExistingParent,
          });
          importedCount++;
        }
      });
    }

    const errorsCsv =
      failedRows.length > 0
        ? Papa.unparse(
            failedRows.map((f) => ({
              Row: f.rowNumber,
              'Admission No': neutralizeCsvCell(f.admissionNo),
              'Student Name': neutralizeCsvCell(f.studentName),
              Error: neutralizeCsvCell(f.reason),
            }))
          )
        : null;

    return NextResponse.json(
      {
        importedCount,
        failedCount: failedRows.length,
        queued,
        errors: failedRows,
        warnings,
        credentials,
        errorsCsv,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[Student Import] error:', err);
    return NextResponse.json(
      { error: 'Failed to process import file' },
      { status: 500 }
    );
  }
}
