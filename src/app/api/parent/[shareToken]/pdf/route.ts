import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { calculateExamResult } from '@/lib/calculations';
import { generateMarksheetPdfBuffer } from '@/lib/pdf';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ shareToken: string }> }
) {
  if (process.env.ENABLE_LEGACY_SHARE_LINKS !== 'true') {
    return NextResponse.json(
      { error: 'Legacy share links are disabled. Please sign in at /login.' },
      { status: 404 }
    );
  }

  const { shareToken } = await context.params;
  const { searchParams } = new URL(req.url);
  const examId = searchParams.get('examId');

  const student = await prisma.student.findUnique({
    where: { share_token: shareToken },
    include: {
      school: true,
      class: true,
    },
  });

  if (!student || !student.is_active) {
    return NextResponse.json({ error: 'Student not found' }, { status: 404 });
  }

  const exam = await prisma.exam.findFirst({
    where: {
      school_id: student.school_id,
      is_published: true,
      ...(examId ? { id: examId } : {}),
    },
    orderBy: { created_at: 'desc' },
  });

  if (!exam) {
    return NextResponse.json(
      { error: 'Published exam not found' },
      { status: 404 }
    );
  }

  const marks = await prisma.mark.findMany({
    where: {
      school_id: student.school_id,
      exam_id: exam.id,
      student_id: student.id,
    },
    include: { subject: true },
    orderBy: { subject: { name: 'asc' } },
  });

  const result = calculateExamResult(
    marks.map((m) => ({
      subjectId: m.subject_id,
      subjectName: m.subject.name,
      marksObtained: Number(m.marks_obtained),
      maxMarks: Number(m.max_marks),
      remarks: m.remarks,
    }))
  );

  const pdfBuffer = await generateMarksheetPdfBuffer({
    school: {
      name: student.school.name,
      code: student.school.code,
      address: student.school.address,
      academicYear: student.school.academic_year,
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

  const safeAdmission = student.admission_no.replace(/[^a-zA-Z0-9._-]/g, '_');
  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="marksheet_${safeAdmission}.pdf"`,
      'Cache-Control': 'no-store',
    },
  });
}
