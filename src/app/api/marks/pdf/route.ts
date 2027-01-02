import { NextRequest, NextResponse } from 'next/server';
import JSZip from 'jszip';
import {
  getParentLinkedStudentIds,
  requireAuth,
} from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { calculateExamResult } from '@/lib/calculations';
import { generateMarksheetPdfBuffer } from '@/lib/pdf';
import { checkRateLimit, rateLimitExceededResponse } from '@/lib/rateLimit';
import { getTodayIstDate } from '@/lib/academicYear';
import { canViewConsolidatedMarksheet } from '@/lib/teacherAcl';

function sanitizeFilename(value: string): string {
  return value.trim().replace(/[^a-zA-Z0-9._-]/g, '_') || 'document';
}

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const limit = await checkRateLimit(
    `marks-pdf:${user.schoolId}:${user.userId}`,
    15,
    60
  );
  if (!limit.allowed) {
    return rateLimitExceededResponse(
      limit.retryAfterSeconds,
      'Too many PDF download requests. Please wait a moment and try again.'
    );
  }

  const { searchParams } = new URL(req.url);
  const examId = searchParams.get('examId');
  const studentId = searchParams.get('studentId');
  const classId = searchParams.get('classId');
  const bulk = searchParams.get('bulk') === 'true';

  if (!examId) {
    return NextResponse.json({ error: 'examId is required' }, { status: 400 });
  }

  const isPrivilegedStaff =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'SCHOOL_OWNER' ||
    user.role === 'ADMIN_CLERK';

  // Bulk ZIP only for SUPER_ADMIN, SCHOOL_OWNER, ADMIN_CLERK
  if (bulk) {
    if (!isPrivilegedStaff) {
      return NextResponse.json(
        { error: 'Forbidden: Bulk marksheet export requires owner or clerk role.' },
        { status: 403 }
      );
    }
    if (!classId) {
      return NextResponse.json(
        { error: 'classId is required for bulk ZIP' },
        { status: 400 }
      );
    }
  }

  const [school, exam] = await Promise.all([
    prisma.school.findUnique({ where: { id: user.schoolId } }),
    prisma.exam.findFirst({ where: { id: examId, school_id: user.schoolId } }),
  ]);

  if (!school || !exam) {
    return NextResponse.json(
      { error: 'School or exam not found' },
      { status: 404 }
    );
  }

  // Only privileged staff may generate draft/unpublished marksheet PDFs
  if (!exam.is_published && !isPrivilegedStaff) {
    return NextResponse.json(
      { error: 'Forbidden: Unpublished exam marksheets cannot be downloaded.' },
      { status: 403 }
    );
  }

  if (bulk && classId) {
    const students = await prisma.student.findMany({
      where: { school_id: user.schoolId, class_id: classId, is_active: true },
      include: {
        class: true,
        marks: {
          where: { exam_id: examId, school_id: user.schoolId },
          include: { subject: true },
          orderBy: { subject: { name: 'asc' } },
        },
      },
      orderBy: { roll_no: 'asc' },
    });

    const zip = new JSZip();
    for (const student of students) {
      if (student.marks.length === 0) continue;
      const result = calculateExamResult(
        student.marks.map((m) => ({
          subjectId: m.subject_id,
          subjectName: m.subject.name,
          marksObtained: Number(m.marks_obtained),
          maxMarks: Number(m.max_marks),
          remarks: m.remarks,
        }))
      );
      const pdfBuf = await generateMarksheetPdfBuffer({
        school: {
          name: school.name,
          code: school.code,
          address: school.address,
          academicYear: school.academic_year,
        },
        student: {
          fullName: student.full_name,
          admissionNo: student.admission_no,
          rollNo: student.roll_no,
          className: student.class.name,
          section: student.class.section,
          parentName: student.parent_name,
        },
        exam: { name: exam.name, academicYear: exam.academic_year },
        result,
      });
      zip.file(
        `${student.roll_no}_${sanitizeFilename(student.admission_no)}_${sanitizeFilename(student.full_name)}.pdf`,
        pdfBuf
      );
    }

    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="marksheets_${sanitizeFilename(exam.name)}.zip"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (!studentId) {
    return NextResponse.json(
      { error: 'studentId is required for single PDF' },
      { status: 400 }
    );
  }

  const student = await prisma.student.findFirst({
    where: { id: studentId, school_id: user.schoolId },
    include: {
      class: true,
      marks: {
        where: { exam_id: examId, school_id: user.schoolId },
        include: { subject: true },
        orderBy: { subject: { name: 'asc' } },
      },
    },
  });

  if (!student) {
    return NextResponse.json({ error: 'Student not found' }, { status: 404 });
  }

  if (user.role === 'STUDENT' && student.user_id !== user.userId) {
    return NextResponse.json(
      { error: 'Forbidden: You may only download your own marksheet.' },
      { status: 403 }
    );
  }

  if (user.role === 'PARENT') {
    const linkedIds = await getParentLinkedStudentIds(user.schoolId, user.userId);
    if (!linkedIds.includes(student.id)) {
      return NextResponse.json(
        { error: 'Forbidden: Student is not linked to this parent account.' },
        { status: 403 }
      );
    }
  }

  if (user.role === 'TEACHER') {
    const allowed = await canViewConsolidatedMarksheet(
      user,
      student.class_id,
      getTodayIstDate()
    );
    if (!allowed) {
      return NextResponse.json(
        { error: 'Forbidden: Only the active Class Teacher can export the consolidated marksheet PDF.' },
        { status: 403 }
      );
    }
  }

  const result = calculateExamResult(
    student.marks.map((m) => ({
      subjectId: m.subject_id,
      subjectName: m.subject.name,
      marksObtained: Number(m.marks_obtained),
      maxMarks: Number(m.max_marks),
      remarks: m.remarks,
    }))
  );

  const pdfBuffer = await generateMarksheetPdfBuffer({
    school: {
      name: school.name,
      code: school.code,
      address: school.address,
      academicYear: school.academic_year,
    },
    student: {
      fullName: student.full_name,
      admissionNo: student.admission_no,
      rollNo: student.roll_no,
      className: student.class.name,
      section: student.class.section,
      parentName: student.parent_name,
    },
    exam: { name: exam.name, academicYear: exam.academic_year },
    result,
  });

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="marksheet_${sanitizeFilename(student.admission_no)}.pdf"`,
      'Cache-Control': 'no-store',
    },
  });
}
