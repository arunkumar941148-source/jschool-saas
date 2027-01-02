'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import {
  Save,
  FileDown,
  Archive,
  Globe,
  Lock,
  Table,
  FileSpreadsheet,
  Info,
} from 'lucide-react';
import { deriveGrade, roundPercentage } from '@/lib/calculations';

interface ExamItem {
  id: string;
  name: string;
  academic_year: string;
  is_published: boolean;
  review_note?: string | null;
  sent_back_at?: string | null;
}

interface ClassItem {
  id: string;
  name: string;
  section: string;
  isHomeroom?: boolean;
}

interface SubjectItem {
  id: string;
  name: string;
  max_marks: number;
  isEditableByMe?: boolean;
}

interface StudentItem {
  id: string;
  roll_no: number;
  admission_no: string;
  full_name: string;
  share_token: string;
}

interface ConsolidatedPayload {
  class: { id: string; name: string; section: string };
  exam: { id: string; name: string; academic_year: string; is_published: boolean };
  subjects: Array<{
    id: string;
    name: string;
    maxMarks: number;
    isEditableByMe: boolean;
  }>;
  rows: Array<{
    studentId: string;
    rollNo: number;
    admissionNo: string;
    fullName: string;
    subjectMarks: Record<string, { marksObtained: number; maxMarks: number } | null>;
    totalObtained: number;
    totalMax: number;
    percentage: number;
  }>;
}

function MarksSkeleton() {
  return (
    <AppShell>
      <div className="animate-pulse space-y-4">
        <div className="h-8 w-56 rounded-lg bg-slate-200" />
        <div className="h-12 rounded-2xl bg-white" />
        <div className="h-64 rounded-2xl bg-white" />
      </div>
    </AppShell>
  );
}

function MarksContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [school, setSchool] = useState<{ name: string; code: string } | null>(null);
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [examId, setExamId] = useState('');
  const [classId, setClassId] = useState('');
  const [activeTab, setActiveTab] = useState<'entry' | 'consolidated'>(
    searchParams.get('tab') === 'consolidated' ? 'consolidated' : 'entry'
  );

  // Entry tab state
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [canViewConsolidated, setCanViewConsolidated] = useState(false);
  const [grid, setGrid] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Consolidated tab state
  const [consData, setConsData] = useState<ConsolidatedPayload | null>(null);
  const [consError, setConsError] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      const [meRes, examRes, clsRes] = await Promise.all([
        fetch('/api/auth/me'),
        fetch('/api/exams'),
        fetch('/api/classes'),
      ]);
      if (meRes.status === 401) {
        router.push('/login');
        return;
      }
      const me = await meRes.json();
      if (me.user.role === 'PARENT' || me.user.role === 'STUDENT') {
        router.push(me.homeRoute || '/login');
        return;
      }
      const ex = await examRes.json();
      const cls = await clsRes.json();
      setSchool(me.school);
      setUser(me.user);
      const exList: ExamItem[] = ex.exams || [];
      const clsList: ClassItem[] = cls.classes || [];
      setExams(exList);
      setClasses(clsList);
      const paramExam = searchParams.get('examId');
      const paramClass = searchParams.get('classId');
      if (paramExam && exList.some((e) => e.id === paramExam)) setExamId(paramExam);
      else if (exList.length > 0) setExamId(exList[0].id);

      if (paramClass && clsList.some((c) => c.id === paramClass)) setClassId(paramClass);
      else if (clsList.length > 0) setClassId(clsList[0].id);
    }
    void init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!examId || !classId) return;
    let cancelled = false;
    fetch(`/api/marks?examId=${examId}&classId=${classId}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        setSavedMsg(null);
        setErrorMsg(null);
        setStudents(data.students || []);
        setSubjects(data.subjects || []);
        setCanViewConsolidated(Boolean(data.canViewConsolidated));
        const nextGrid: Record<string, string> = {};
        for (const m of data.marks || []) {
          nextGrid[`${m.student_id}::${m.subject_id}`] = String(
            m.marks_obtained
          );
        }
        setGrid(nextGrid);
      });
    return () => {
      cancelled = true;
    };
  }, [examId, classId]);

  const [loadedConsKey, setLoadedConsKey] = useState<string | null>(null);
  const currentConsKey = `${classId}::${examId}`;

  useEffect(() => {
    if (activeTab !== 'consolidated' || !examId || !classId) return;
    let cancelled = false;
    const reqKey = `${classId}::${examId}`;
    fetch(`/api/marks/consolidated?classId=${classId}&examId=${examId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Cannot load consolidated sheet');
        return data as ConsolidatedPayload;
      })
      .then((data) => {
        if (!cancelled) {
          setConsData(data);
          setConsError(null);
          setLoadedConsKey(reqKey);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setConsData(null);
          setConsError(err instanceof Error ? err.message : 'Unable to load sheet');
          setLoadedConsKey(reqKey);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, examId, classId]);

  const effectiveConsLoading =
    activeTab === 'consolidated' &&
    Boolean(examId && classId) &&
    loadedConsKey !== currentConsKey;

  const activeExam = exams.find((e) => e.id === examId);
  const canPublish =
    user?.role === 'SCHOOL_OWNER' || user?.role === 'SUPER_ADMIN';
  const canBulkZip =
    user?.role === 'SCHOOL_OWNER' ||
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'ADMIN_CLERK';
  const showConsolidatedTab = user?.role !== 'TEACHER' || canViewConsolidated;
  const effectiveTab =
    activeTab === 'consolidated' && showConsolidatedTab ? 'consolidated' : 'entry';

  function updateCell(studentId: string, subjectId: string, value: string) {
    setGrid((prev) => ({
      ...prev,
      [`${studentId}::${subjectId}`]: value,
    }));
    setSavedMsg(null);
    setErrorMsg(null);
  }

  async function handleSaveMarks() {
    if (!examId || !classId) return;
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const entries: Array<{
        studentId: string;
        subjectId: string;
        marksObtained: number;
        maxMarks: number;
      }> = [];

      for (const st of students) {
        for (const sub of subjects) {
          if (sub.isEditableByMe === false) continue;
          const raw = grid[`${st.id}::${sub.id}`];
          if (raw !== undefined && raw !== '') {
            const num = Number(raw);
            if (!Number.isNaN(num) && num >= 0 && num <= sub.max_marks) {
              entries.push({
                studentId: st.id,
                subjectId: sub.id,
                marksObtained: num,
                maxMarks: sub.max_marks,
              });
            }
          }
        }
      }

      if (entries.length === 0) {
        setErrorMsg('Enter at least one valid mark in an editable subject before saving.');
        return;
      }

      const res = await fetch('/api/marks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId, classId, entries }),
      });

      const data = await res.json();
      if (res.ok) {
        setSavedMsg(`Saved ${entries.length} draft mark entries!`);
      } else {
        setErrorMsg(data.error || 'Failed to save marks');
      }
    } finally {
      setSaving(false);
    }
  }

  async function togglePublish() {
    if (!activeExam || !canPublish) return;
    const res = await fetch('/api/exams', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        examId: activeExam.id,
        isPublished: !activeExam.is_published,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setExams((prev) =>
        prev.map((e) => (e.id === data.exam.id ? data.exam : e))
      );
    }
  }

  const activeClassObj = classes.find((c) => c.id === classId);
  const hasEditableSubjects = subjects.some((s) => s.isEditableByMe !== false);

  return (
    <AppShell
      schoolName={school?.name}
      schoolCode={school?.code}
      userName={user?.fullName}
      userRole={user?.role}
      userLoginCode={user?.loginCode}
    >
      <div className="mb-5 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            Marks &amp; Consolidated Marksheet
          </h1>
          <p className="text-sm text-slate-500">
            {effectiveTab === 'consolidated'
              ? 'Read-only class-wide view of all subjects to spot missing entries before publishing.'
              : 'Enter draft marks inline for subjects personally mapped to you.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={examId}
            onChange={(e) => setExamId(e.target.value)}
            data-testid="marks-exam-select"
            className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-xs outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.academic_year})
              </option>
            ))}
          </select>

          <select
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            data-testid="marks-class-select"
            className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-xs outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} - {c.section}
                {c.isHomeroom && user?.role === 'TEACHER' ? ' (Homeroom)' : ''}
              </option>
            ))}
          </select>

          {activeExam && canPublish && (
            <button
              type="button"
              onClick={togglePublish}
              data-testid="publish-exam-btn"
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition active:scale-[0.98] ${
                activeExam.is_published
                  ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {activeExam.is_published ? (
                <>
                  <Globe className="h-3.5 w-3.5" />
                  Published
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Publish Exam
                </>
              )}
            </button>
          )}

          {examId && classId && canBulkZip && (
            <a
              href={`/api/marks/pdf?examId=${examId}&classId=${classId}&bulk=true`}
              data-testid="bulk-pdf-btn"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-50 active:scale-[0.98]"
            >
              <Archive className="h-3.5 w-3.5" />
              Bulk ZIP PDFs
            </a>
          )}
        </div>
      </div>

      {/* Mode Switcher Tabs: My Subject Entry vs Consolidated Sheet */}
      {showConsolidatedTab && (
        <div
          role="tablist"
          aria-label="Marks View Mode"
          className="mb-4 inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'entry'}
            onClick={() => setActiveTab('entry')}
            data-testid="marks-tab-entry"
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition ${
              effectiveTab === 'entry'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            My Subject Entry
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'consolidated'}
            onClick={() => setActiveTab('consolidated')}
            data-testid="marks-tab-consolidated"
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition ${
              effectiveTab === 'consolidated'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Table className="h-3.5 w-3.5" />
            Consolidated Sheet (Read-Only)
          </button>
        </div>
      )}

      {activeExam && !activeExam.is_published && activeExam.review_note && (
        <div
          data-testid="exam-send-back-banner"
          className="mb-4 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-900 shadow-xs"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
            Returned by Principal for Revision
          </p>
          <p className="mt-1">{activeExam.review_note}</p>
        </div>
      )}

      {effectiveTab === 'entry' ? (
        <>
          {savedMsg && (
            <div
              data-testid="marks-saved-banner"
              className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 shadow-xs"
            >
              {savedMsg}
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 shadow-xs">
              {errorMsg}
            </div>
          )}

          {/* Spreadsheet-like Inline Grid */}
          {user?.role === 'TEACHER' && subjects.length === 0 ? (
            <div
              data-testid="no-mapped-subjects-entry"
              className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"
            >
              <p className="text-sm font-bold text-slate-800">
                No subjects mapped to you in this class
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Only your personally mapped subjects appear on the entry tab.
                {showConsolidatedTab
                  ? ' Switch to the Consolidated Sheet tab to review all subjects read-only.'
                  : ''}
              </p>
              {showConsolidatedTab && (
                <button
                  type="button"
                  onClick={() => setActiveTab('consolidated')}
                  className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
                >
                  <Table className="h-3.5 w-3.5" />
                  Open Consolidated Sheet
                </button>
              )}
            </div>
          ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3.5 py-3.5">Roll</th>
                    <th className="px-3.5 py-3.5">Student</th>
                    {subjects.map((sub) => (
                      <th key={sub.id} className="px-3 py-3.5 text-center">
                        <span className="inline-flex items-center gap-1">
                          {sub.isEditableByMe === false && (
                            <Lock className="h-3 w-3 text-slate-400" />
                          )}
                          {sub.name}
                        </span>
                        <div className="text-[10px] font-medium text-slate-400">
                          /{sub.max_marks}
                          {sub.isEditableByMe === false ? ' • Read-Only' : ''}
                        </div>
                      </th>
                    ))}
                    <th className="px-3.5 py-3.5 text-right">Total</th>
                    <th className="px-3.5 py-3.5 text-right">%</th>
                    <th className="px-3.5 py-3.5 text-center">Grade</th>
                    {showConsolidatedTab && (
                      <th className="px-3.5 py-3.5 text-right">PDF</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.map((st) => {
                    let totalObt = 0;
                    let totalMax = 0;
                    for (const sub of subjects) {
                      const val = Number(grid[`${st.id}::${sub.id}`] || 0);
                      if (!Number.isNaN(val)) totalObt += val;
                      totalMax += sub.max_marks;
                    }
                    const pct =
                      totalMax > 0 ? roundPercentage((totalObt / totalMax) * 100) : 0;
                    const grade = deriveGrade(pct);

                    return (
                      <tr key={st.id} className="transition hover:bg-slate-50/70">
                        <td className="px-3.5 py-2.5 font-semibold text-slate-600">
                          {st.roll_no}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-slate-900">
                            {st.full_name}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {st.admission_no}
                          </div>
                        </td>
                        {subjects.map((sub) => {
                          const locked = sub.isEditableByMe === false;
                          return (
                            <td key={sub.id} className="px-2 py-2 text-center">
                              <input
                                type="number"
                                min={0}
                                max={sub.max_marks}
                                step="0.5"
                                disabled={locked}
                                readOnly={locked}
                                value={grid[`${st.id}::${sub.id}`] ?? ''}
                                onChange={(e) =>
                                  !locked && updateCell(st.id, sub.id, e.target.value)
                                }
                                data-testid={`mark-input-${st.admission_no}-${sub.name}`}
                                className={`min-h-[40px] w-16 rounded-xl border px-2 py-1 text-center text-sm font-bold outline-none transition ${
                                  locked
                                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500'
                                    : 'border-slate-200 text-slate-900 focus:border-orange-500 focus:ring-2 focus:ring-orange-100'
                                }`}
                              />
                            </td>
                          );
                        })}
                        <td className="px-3.5 py-2.5 text-right font-extrabold text-slate-900">
                          {totalObt} / {totalMax}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-bold text-slate-700">
                          {pct.toFixed(2)}%
                        </td>
                        <td className="px-3.5 py-2.5 text-center">
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700">
                            {grade}
                          </span>
                        </td>
                        {showConsolidatedTab && (
                          <td className="px-3.5 py-2.5 text-right">
                            <a
                              href={`/api/marks/pdf?examId=${examId}&studentId=${st.id}`}
                              data-testid={`pdf-btn-${st.admission_no}`}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-orange-100 hover:text-orange-700"
                            >
                              <FileDown className="h-3.5 w-3.5" />
                              PDF
                            </a>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {hasEditableSubjects && (
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={handleSaveMarks}
                disabled={saving || students.length === 0}
                data-testid="save-marks-btn"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-orange-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 active:scale-[0.98] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Draft Marks'}
              </button>
            </div>
          )}
        </>
      ) : (
        <section
          data-testid="consolidated-marksheet-view"
          className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold">
                  {activeClassObj
                    ? `${activeClassObj.name} - ${activeClassObj.section}`
                    : 'Class'}{' '}
                  Consolidated Marksheet
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-700 px-2.5 py-0.5 text-[10px] font-bold text-slate-200">
                  <Lock className="h-3 w-3" /> Read-Only
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-300">
                Other teachers&apos; subjects are locked for academic integrity.
              </p>
            </div>
            <span className="flex items-center gap-1.5 text-xs text-slate-300">
              <Info className="h-3.5 w-3.5 text-orange-400" />
              Missing entries show as Pending
            </span>
          </div>

          {effectiveConsLoading ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Loading consolidated marksheet...
            </div>
          ) : consError ? (
            <div className="p-6 text-center text-sm font-semibold text-red-700">
              {consError}
            </div>
          ) : !consData ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Select a class and exam to inspect the consolidated sheet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3.5">Student</th>
                    {consData.subjects.map((sub) => (
                      <th key={sub.id} className="px-3 py-3.5 text-center">
                        <span className="inline-flex items-center gap-1">
                          {!sub.isEditableByMe && <Lock className="h-3 w-3" />}
                          {sub.name}
                          {sub.isEditableByMe && user?.role === 'TEACHER' && (
                            <span className="font-normal text-orange-600">(You)</span>
                          )}
                        </span>
                      </th>
                    ))}
                    <th className="px-4 py-3.5 text-right">Total (%)</th>
                    <th className="px-4 py-3.5 text-right">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {consData.rows.map((row) => (
                    <tr key={row.studentId} className="hover:bg-slate-50">
                      <td className="whitespace-nowrap px-4 py-3 font-bold text-slate-900">
                        {String(row.rollNo).padStart(2, '0')}. {row.fullName}
                      </td>
                      {consData.subjects.map((sub) => {
                        const cell = row.subjectMarks[sub.id];
                        return (
                          <td
                            key={sub.id}
                            className={`px-3 py-3 text-center ${
                              sub.isEditableByMe && user?.role === 'TEACHER'
                                ? 'font-bold text-orange-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {cell ? (
                              cell.marksObtained
                            ) : (
                              <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                                Pending
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-4 py-3 text-right font-extrabold text-slate-900">
                        {row.totalObtained}{' '}
                        <span className="text-xs font-medium text-slate-500">
                          ({row.percentage}%)
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <a
                          href={`/api/marks/pdf?examId=${examId}&studentId=${row.studentId}`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 transition hover:bg-orange-100 hover:text-orange-700"
                        >
                          <FileDown className="h-3.5 w-3.5" />
                          PDF
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </AppShell>
  );
}

export default function MarksPage() {
  return (
    <Suspense fallback={<MarksSkeleton />}>
      <MarksContent />
    </Suspense>
  );
}
