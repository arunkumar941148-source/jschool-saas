export interface SubjectMarkSummary {
  subjectId: string;
  subjectName: string;
  marksObtained: number;
  maxMarks: number;
  percentage: number;
  grade: string;
  remarks?: string | null;
}

export interface ExamResultSummary {
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: string;
  subjects: SubjectMarkSummary[];
}

export function roundPercentage(value: number): number {
  return Math.round(value * 100) / 100;
}

export function deriveGrade(percentage: number): string {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B+';
  if (percentage >= 60) return 'B';
  if (percentage >= 50) return 'C';
  if (percentage >= 40) return 'D';
  return 'F';
}

export function calculateAttendancePercentage(
  presentCount: number,
  totalDays: number
): number {
  if (totalDays <= 0) return 0;
  return roundPercentage((presentCount / totalDays) * 100);
}

export function calculateExamResult(
  rows: Array<{
    subjectId: string;
    subjectName: string;
    marksObtained: number;
    maxMarks: number;
    remarks?: string | null;
  }>
): ExamResultSummary {
  let totalObtained = 0;
  let totalMax = 0;

  const subjects: SubjectMarkSummary[] = rows.map((row) => {
    const obtained = Number(row.marksObtained);
    const max = Number(row.maxMarks);
    totalObtained += obtained;
    totalMax += max;
    const pct = max > 0 ? roundPercentage((obtained / max) * 100) : 0;
    return {
      subjectId: row.subjectId,
      subjectName: row.subjectName,
      marksObtained: obtained,
      maxMarks: max,
      percentage: pct,
      grade: deriveGrade(pct),
      remarks: row.remarks ?? null,
    };
  });

  const percentage =
    totalMax > 0 ? roundPercentage((totalObtained / totalMax) * 100) : 0;

  return {
    totalObtained: Math.round(totalObtained * 100) / 100,
    totalMax: Math.round(totalMax * 100) / 100,
    percentage,
    grade: deriveGrade(percentage),
    subjects,
  };
}
