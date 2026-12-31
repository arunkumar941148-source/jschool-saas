import { NextRequest, NextResponse } from 'next/server';
import JSZip from 'jszip';
import { requireAuth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { calculateExamResult } from '@/lib/calculations';
import { generateMarksheetPdfBuffer } from '@/lib/pdf';

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const examId = searchParams.get('examId');
  const studentId = searchParams.get('studentId');
  const classId = searchParams.get('classId');
  const bulk = searchParams.get('bulk') === 'true';

  if (!examId) {
    return NextResponse.json({ error: 'examId is required' }, { status: 400 });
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
        `${student.roll_no}_${student.admission_no}_${student.full_name.replace(/\s+/g, '_')}.pdf`,
        pdfBuf
      );
    }

    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="marksheets_${exam.name.replace(/\s+/g, '_')}.zip"`,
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
      'Content-Disposition': `attachment; filename="marksheet_${student.admission_no}.pdf"`,
    },
  });
}
