import { describe, it, expect } from 'vitest';
import {
  calculateAttendancePercentage,
  calculateExamResult,
  deriveGrade,
} from '../calculations';

describe('calculations', () => {
  it('calculates attendance percentage rounded to 2 decimals', () => {
    expect(calculateAttendancePercentage(27, 30)).toBe(90);
    expect(calculateAttendancePercentage(28, 30)).toBe(93.33);
    expect(calculateAttendancePercentage(0, 0)).toBe(0);
  });

  it('derives grades accurately', () => {
    expect(deriveGrade(92)).toBe('A+');
    expect(deriveGrade(84)).toBe('A');
    expect(deriveGrade(73)).toBe('B+');
    expect(deriveGrade(65)).toBe('B');
    expect(deriveGrade(55)).toBe('C');
    expect(deriveGrade(42)).toBe('D');
    expect(deriveGrade(35)).toBe('F');
  });

  it('calculates total absolute marks and percentage for an exam', () => {
    const result = calculateExamResult([
      { subjectId: '1', subjectName: 'Mathematics', marksObtained: 92, maxMarks: 100 },
      { subjectId: '2', subjectName: 'Science', marksObtained: 85, maxMarks: 100 },
      { subjectId: '3', subjectName: 'English', marksObtained: 88, maxMarks: 100 },
      { subjectId: '4', subjectName: 'Social Studies', marksObtained: 80, maxMarks: 100 },
      { subjectId: '5', subjectName: 'Hindi', marksObtained: 87, maxMarks: 100 },
    ]);

    expect(result.totalObtained).toBe(432);
    expect(result.totalMax).toBe(500);
    expect(result.percentage).toBe(86.4);
    expect(result.grade).toBe('A');
    expect(result.subjects).toHaveLength(5);
  });
});
