import { chromium } from 'playwright';
import type { ExamResultSummary } from './calculations';

export interface MarksheetPdfInput {
  school: {
    name: string;
    code: string;
    address: string;
    academicYear: string;
  };
  student: {
    fullName: string;
    admissionNo: string;
    rollNo: number;
    className: string;
    section: string;
    parentName: string;
  };
  exam: {
    name: string;
    academicYear: string;
  };
  result: ExamResultSummary;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderMarksheetHtml(data: MarksheetPdfInput): string {
  const rowsHtml = data.result.subjects
    .map(
      (sub, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td class="subject-name">${escapeHtml(sub.subjectName)}</td>
        <td class="num">${sub.marksObtained}</td>
        <td class="num">${sub.maxMarks}</td>
        <td class="num">${sub.percentage.toFixed(2)}%</td>
        <td class="center"><span class="grade-pill">${escapeHtml(sub.grade)}</span></td>
      </tr>
    `
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Marksheet - ${escapeHtml(data.student.fullName)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      padding: 36px;
    }
    .sheet {
      border: 2px solid #1e293b;
      border-radius: 12px;
      padding: 28px;
    }
    .header {
      text-align: center;
      border-bottom: 2px solid #e2e8f0;
      padding-bottom: 16px;
      margin-bottom: 20px;
    }
    .school-name {
      font-size: 24px;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: -0.02em;
    }
    .school-meta {
      font-size: 12px;
      color: #475569;
      margin-top: 4px;
    }
    .exam-badge {
      display: inline-block;
      margin-top: 12px;
      padding: 5px 14px;
      background: #fff7ed;
      color: #c2410c;
      border: 1px solid #fdba74;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .student-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px 24px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 14px 18px;
      margin-bottom: 20px;
      font-size: 13px;
    }
    .student-grid div strong {
      color: #475569;
      font-weight: 600;
      margin-right: 6px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 20px;
      font-size: 13px;
    }
    th {
      background: #1e293b;
      color: #ffffff;
      text-align: left;
      padding: 10px 12px;
      font-weight: 600;
    }
    th.num, td.num { text-align: right; }
    th.center, td.center { text-align: center; }
    td {
      padding: 10px 12px;
      border-bottom: 1px solid #e2e8f0;
    }
    tr:nth-child(even) td {
      background: #f8fafc;
    }
    .subject-name { font-weight: 600; }
    .grade-pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 6px;
      background: #eff6ff;
      color: #1d4ed8;
      font-weight: 700;
      font-size: 12px;
    }
    .summary-bar {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      margin-bottom: 28px;
    }
    .summary-card {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 12px 16px;
      text-align: center;
    }
    .summary-label {
      font-size: 11px;
      text-transform: uppercase;
      color: #64748b;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .summary-value {
      font-size: 20px;
      font-weight: 800;
      color: #0f172a;
      margin-top: 4px;
    }
    .footer {
      display: flex;
      justify-content: space-between;
      margin-top: 36px;
      padding-top: 16px;
      border-top: 1px dashed #cbd5e1;
      font-size: 12px;
      color: #475569;
    }
    .sig-line {
      width: 160px;
      border-top: 1px solid #334155;
      padding-top: 6px;
      text-align: center;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="school-name">${escapeHtml(data.school.name)}</div>
      <div class="school-meta">${escapeHtml(data.school.address)} • Code: ${escapeHtml(data.school.code)}</div>
      <div class="exam-badge">${escapeHtml(data.exam.name)} — Academic Year ${escapeHtml(data.exam.academicYear)}</div>
    </div>

    <div class="student-grid">
      <div><strong>Student Name:</strong> ${escapeHtml(data.student.fullName)}</div>
      <div><strong>Admission No:</strong> ${escapeHtml(data.student.admissionNo)}</div>
      <div><strong>Class & Section:</strong> ${escapeHtml(data.student.className)} - ${escapeHtml(data.student.section)}</div>
      <div><strong>Roll No:</strong> ${data.student.rollNo}</div>
      <div><strong>Parent / Guardian:</strong> ${escapeHtml(data.student.parentName)}</div>
      <div><strong>Status:</strong> ${data.result.percentage >= 40 ? 'PASS' : 'NEEDS IMPROVEMENT'}</div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width: 44px;">#</th>
          <th>Subject</th>
          <th class="num">Marks Obtained</th>
          <th class="num">Max Marks</th>
          <th class="num">Percentage</th>
          <th class="center">Grade</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="summary-bar">
      <div class="summary-card">
        <div class="summary-label">Total Absolute Marks</div>
        <div class="summary-value">${data.result.totalObtained} / ${data.result.totalMax}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">Overall Percentage</div>
        <div class="summary-value">${data.result.percentage.toFixed(2)}%</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">Overall Grade</div>
        <div class="summary-value">${escapeHtml(data.result.grade)}</div>
      </div>
    </div>

    <div class="footer">
      <div class="sig-line">Class Teacher</div>
      <div class="sig-line">Principal / Head of School</div>
    </div>
  </div>
</body>
</html>`;
}

export async function generateMarksheetPdfBuffer(
  data: MarksheetPdfInput
): Promise<Buffer> {
  const html = renderMarksheetHtml(data);
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '12mm', right: '12mm', bottom: '12mm', left: '12mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
