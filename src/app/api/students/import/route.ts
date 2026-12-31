import { NextRequest, NextResponse } from 'next/server';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import crypto from 'crypto';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { csvStudentRowSchema } from '@/lib/validation';
import { bulkImportQueue } from '@/lib/queue';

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
    'SCHOOL_OWNER',
    'ADMIN_CLERK',
    'SUPER_ADMIN',
  ]);
  if (errorResponse) return errorResponse;

  try {
    let rawRows: RawCsvRow[] = [];
    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
      }

      const fileName = file.name.toLowerCase();
      if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const firstSheet = workbook.SheetNames[0];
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
      const body = await req.json();
      if (Array.isArray(body?.rows)) {
        rawRows = body.rows;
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

    if (validRows.length > 100) {
      await bulkImportQueue.add('import-students', {
        schoolId: user.schoolId,
        rows: validRows,
      });
      queued = true;
      importedCount = validRows.length;
    } else if (validRows.length > 0) {
      // Auto-create missing classes & insert students in a transaction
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

          await tx.student.create({
            data: {
              school_id: user.schoolId,
              class_id: classId,
              admission_no: row.admissionNo,
              roll_no: row.rollNo,
              full_name: row.studentName,
              parent_name: row.parentName,
              parent_phone: row.parentPhone,
              share_token: crypto.randomBytes(12).toString('hex'),
            },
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
              'Admission No': f.admissionNo,
              'Student Name': f.studentName,
              Error: f.reason,
            }))
          )
        : null;

    return NextResponse.json({
      importedCount,
      failedCount: failedRows.length,
      queued,
      errors: failedRows,
      errorsCsv,
    });
  } catch (err) {
    console.error('[Student Import] error:', err);
    return NextResponse.json(
      { error: 'Failed to process import file' },
      { status: 500 }
    );
  }
}
