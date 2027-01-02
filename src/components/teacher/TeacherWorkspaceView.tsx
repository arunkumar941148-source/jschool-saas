'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  BookOpen,
  Calendar,
  Clock,
  Lock,
  Table,
  Edit3,
  ShieldCheck,
  ShieldAlert,
  Save,
  Check,
  X,
  Info,
  Megaphone,
  Users,
} from 'lucide-react';
import { TodayPraiseStrip, type TodayPraiseItem } from '@/components/TodayPraiseStrip';
import { RaiseRequestPanel } from '@/components/RaiseRequestPanel';
import { Student360Drawer } from '@/components/Student360Drawer';

type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LEAVE';

interface MappedSubjectCard {
  id: string;
  classId: string;
  className: string;
  section: string;
  classLabel: string;
  subjectId: string;
  subjectName: string;
  maxMarks: number;
  studentCount: number;
  enteredCount: number;
  statusLabel: string;
}

interface HomeroomStudent {
  id: string;
  rollNo: number;
  admissionNo: string;
  fullName: string;
  ytdPercentage: number;
  isRusticated: boolean;
  rusticationReason: string | null;
  status: AttendanceStatus;
}

interface TeacherDashboardData {
  date: string;
  todayIst: string;
  school: { id: string; name: string; code: string; academic_year: string };
  teacher: {
    id: string;
    fullName: string;
    loginCode: string;
    isSuspended: boolean;
    suspensionReason: string | null;
  };
  activeExam: {
    id: string;
    name: string;
    academicYear: string;
    isPublished: boolean;
  } | null;
  exams: Array<{
    id: string;
    name: string;
    academicYear: string;
    isPublished: boolean;
  }>;
  homeroom: {
    classId: string;
    className: string;
    section: string;
    label: string;
    isActing: boolean;
    actingFrom: string | null;
    actingUntil: string | null;
    studentCount: number;
    todayAttendance: {
      date: string;
      isMarked: boolean;
      present: number;
      absent: number;
      leave: number;
      rusticated: number;
    };
    students: HomeroomStudent[];
  } | null;
  mappedSubjects: MappedSubjectCard[];
  notices: Array<{
    id: string;
    title: string;
    body: string;
    priority: string;
    audience: string;
    publishedAt: string;
  }>;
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

interface AttendanceStudentRow {
  id: string;
  roll_no: number;
  admission_no: string;
  full_name: string;
  status: AttendanceStatus;
  isRusticated?: boolean;
  rusticationReason?: string | null;
}

const NEXT_STATUS: Record<AttendanceStatus, AttendanceStatus> = {
  PRESENT: 'ABSENT',
  ABSENT: 'LEAVE',
  LEAVE: 'PRESENT',
};

function todayIstIso(): string {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

interface TeacherWorkspaceViewProps {
  praises: TodayPraiseItem[];
}

export function TeacherWorkspaceView({ praises }: TeacherWorkspaceViewProps) {
  const [date, setDate] = useState(todayIstIso());
  const [dashboard, setDashboard] = useState<TeacherDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  // Attendance state (bound to homeroom class)
  const [activeClassId, setActiveClassId] = useState<string | null>(null);
  const [activeClassLabel, setActiveClassLabel] = useState<string>('');
  const [isActing, setIsActing] = useState(false);
  const [actingUntil, setActingUntil] = useState<string | null>(null);
  const [attendanceRows, setAttendanceRows] = useState<AttendanceStudentRow[]>([]);
  const [isMarked, setIsMarked] = useState(false);
  const [teacherSuspended, setTeacherSuspended] = useState(false);
  const [teacherSuspensionReason, setTeacherSuspensionReason] = useState<string | null>(null);
  const [savingAtt, setSavingAtt] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Consolidated marksheet modal
  const [consOpen, setConsOpen] = useState(false);
  const [consData, setConsData] = useState<ConsolidatedPayload | null>(null);
  const [consLoading, setConsLoading] = useState(false);

  // Inline marks entry modal (My Subject only)
  const [marksTarget, setMarksTarget] = useState<MappedSubjectCard | null>(null);
  const [marksStudents, setMarksStudents] = useState<
    Array<{ id: string; roll_no: number; full_name: string; admission_no: string }>
  >([]);
  const [marksValues, setMarksValues] = useState<Record<string, string>>({});
  const [marksLoading, setMarksLoading] = useState(false);
  const [marksSaving, setMarksSaving] = useState(false);

  // Student 360° drawer (read-only)
  const [drawerStudentId, setDrawerStudentId] = useState<string | null>(null);

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setToast({ text, tone });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const loadDashboard = useCallback(async (targetDate: string) => {
    const res = await fetch(`/api/teacher/dashboard?date=${targetDate}`);
    if (!res.ok) {
      setLoading(false);
      return;
    }
    const data = (await res.json()) as TeacherDashboardData;
    setDashboard(data);
    setLoading(false);

    if (data.homeroom) {
      setActiveClassId(data.homeroom.classId);
      setActiveClassLabel(data.homeroom.label);
      setIsActing(data.homeroom.isActing);
      setActingUntil(data.homeroom.actingUntil);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/teacher/dashboard?date=${date}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TeacherDashboardData | null) => {
        if (cancelled) return;
        if (data) {
          setDashboard(data);
          if (data.homeroom) {
            setActiveClassId(data.homeroom.classId);
            setActiveClassLabel(data.homeroom.label);
            setIsActing(data.homeroom.isActing);
            setActingUntil(data.homeroom.actingUntil);
          }
        }
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [date]);

  // Fetch attendance sheet for activeClassId + selected date (preserves suspension lock banner)
  useEffect(() => {
    if (!activeClassId || !date) return;
    let cancelled = false;
    fetch(`/api/attendance?classId=${activeClassId}&date=${date}`)
      .then(async (r) => {
        if (!r.ok) return null;
        return r.json();
      })
      .then((data) => {
        if (cancelled || !data) return;
        setSavedBanner(null);
        setErrorBanner(null);
        setAttendanceRows(data.students || []);
        setIsMarked(Boolean(data.isMarked));
        setTeacherSuspended(Boolean(data.teacherSuspended));
        setTeacherSuspensionReason(data.teacherSuspensionReason ?? null);
        if (typeof data.isActing === 'boolean') {
          setIsActing(data.isActing);
          setActingUntil(data.actingUntil ?? null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeClassId, date]);

  function toggleStudent(studentId: string) {
    setAttendanceRows((prev) =>
      prev.map((s) =>
        s.id === studentId && !s.isRusticated
          ? { ...s, status: NEXT_STATUS[s.status] }
          : s
      )
    );
    setSavedBanner(null);
  }

  async function handleSaveAttendance() {
    const eligible = attendanceRows.filter((s) => !s.isRusticated);
    if (!activeClassId || eligible.length === 0 || teacherSuspended) return;
    setSavingAtt(true);
    setSavedBanner(null);
    setErrorBanner(null);
    try {
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classId: activeClassId,
          date,
          entries: eligible.map((s) => ({
            studentId: s.id,
            status: s.status,
          })),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setIsMarked(true);
        const msg = `Saved attendance for ${eligible.length} students!`;
        setSavedBanner(msg);
        showToast(msg, 'success');
      } else {
        setErrorBanner(data.error || 'Failed to save attendance');
        showToast(data.error || 'Failed to save attendance', 'error');
      }
    } finally {
      setSavingAtt(false);
    }
  }

  async function openConsolidatedModal() {
    const classId = activeClassId ?? dashboard?.homeroom?.classId;
    const examId = dashboard?.activeExam?.id;
    if (!classId || !examId) {
      showToast('No active exam available for consolidated view.', 'error');
      return;
    }
    setConsOpen(true);
    setConsLoading(true);
    setConsData(null);
    try {
      const res = await fetch(
        `/api/marks/consolidated?classId=${classId}&examId=${examId}`
      );
      if (res.ok) {
        setConsData((await res.json()) as ConsolidatedPayload);
      } else {
        const err = await res.json();
        showToast(err.error || 'Unable to load consolidated marksheet', 'error');
        setConsOpen(false);
      }
    } finally {
      setConsLoading(false);
    }
  }

  async function openMarksModal(card: MappedSubjectCard) {
    const examId = dashboard?.activeExam?.id;
    if (!examId) {
      showToast('No active exam created yet.', 'error');
      return;
    }
    setMarksTarget(card);
    setMarksLoading(true);
    setMarksStudents([]);
    setMarksValues({});
    try {
      const res = await fetch(
        `/api/marks?examId=${examId}&classId=${card.classId}`
      );
      if (res.ok) {
        const data = await res.json();
        setMarksStudents(data.students || []);
        const map: Record<string, string> = {};
        for (const m of data.marks || []) {
          if (m.subject_id === card.subjectId) {
            map[m.student_id] = String(m.marks_obtained);
          }
        }
        setMarksValues(map);
      } else {
        const err = await res.json();
        showToast(err.error || 'Could not load subject marks', 'error');
        setMarksTarget(null);
      }
    } finally {
      setMarksLoading(false);
    }
  }

  async function handleSaveSubjectMarks() {
    const examId = dashboard?.activeExam?.id;
    if (!marksTarget || !examId) return;
    const entries = marksStudents
      .map((st) => {
        const raw = marksValues[st.id];
        if (raw === undefined || raw === '') return null;
        const num = Number(raw);
        if (Number.isNaN(num) || num < 0 || num > marksTarget.maxMarks) return null;
        return {
          studentId: st.id,
          subjectId: marksTarget.subjectId,
          marksObtained: num,
          maxMarks: marksTarget.maxMarks,
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);

    if (entries.length === 0) {
      showToast('Enter at least one valid mark before saving.', 'error');
      return;
    }

    setMarksSaving(true);
    try {
      const res = await fetch('/api/marks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId,
          classId: marksTarget.classId,
          entries,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(
          `Draft marks saved for ${marksTarget.subjectName} (${marksTarget.classLabel})!`
        );
        setMarksTarget(null);
        await loadDashboard(date);
      } else {
        showToast(data.error || 'Failed to save draft marks', 'error');
      }
    } finally {
      setMarksSaving(false);
    }
  }

  if (loading || !dashboard) {
    return (
      <div className="animate-pulse space-y-4">
        <div className="h-8 w-56 rounded-lg bg-slate-200" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="h-20 rounded-2xl bg-white" />
          <div className="h-20 rounded-2xl bg-white" />
          <div className="h-20 rounded-2xl bg-white" />
        </div>
        <div className="h-48 rounded-2xl bg-white" />
      </div>
    );
  }

  const hasHomeroom = Boolean(activeClassId);
  const eligible = attendanceRows.filter((s) => !s.isRusticated);
  const rusticatedCount = attendanceRows.length - eligible.length;
  const presentCount = eligible.filter((s) => s.status === 'PRESENT').length;
  const absentCount = eligible.filter((s) => s.status === 'ABSENT').length;
  const leaveCount = eligible.filter((s) => s.status === 'LEAVE').length;
  const uniqueSubjects = Array.from(
    new Set(dashboard.mappedSubjects.map((m) => m.subjectName))
  );
  const firstName = dashboard.teacher.fullName.split(' ')[0] || dashboard.teacher.fullName;

  return (
    <div className="space-y-5 pb-20 md:pb-8">
      {/* Toast */}
      {toast && (
        <div
          data-testid="teacher-toast"
          className={`fixed right-4 top-20 z-50 flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg animate-toast-in ${
            toast.tone === 'success' ? 'bg-slate-900' : 'bg-red-600'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toast.text}
        </div>
      )}

      {/* 1. Unified Conditional Today's Praise Strip (Asia/Kolkata, Clap toggle) */}
      <TodayPraiseStrip
        role="TEACHER"
        archivePraises={praises}
        archiveTitle="Principal Appreciation"
        sectionTestId="teacher-praise-card"
      />

      {/* 2. Greeting & Role Subtitle */}
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            Good day, {firstName}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {hasHomeroom ? (
              <>
                {isActing && (
                  <span
                    data-testid="acting-cover-pill"
                    className="mr-1.5 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800"
                  >
                    <Clock className="h-3 w-3" />
                    Acting Cover{actingUntil ? ` • Until ${actingUntil}` : ''}
                  </span>
                )}
                Class Teacher of{' '}
                <span className="font-bold text-orange-700">{activeClassLabel}</span>
                {uniqueSubjects.length > 0 && (
                  <> • Subject Teacher for {uniqueSubjects.join(', ')}</>
                )}
              </>
            ) : (
              <>
                Subject Teacher Only
                {uniqueSubjects.length > 0 && (
                  <>
                    {' '}
                    •{' '}
                    <span className="font-bold text-slate-700">
                      {uniqueSubjects.join(', ')}
                    </span>{' '}
                    across {dashboard.mappedSubjects.length} section(s)
                  </>
                )}
              </>
            )}
          </p>
        </div>

        {hasHomeroom && (
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              data-testid="attendance-date-input"
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 shadow-xs outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
            />
          </div>
        )}
      </div>

      {/* 3. Minimal KPI Row */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Today&apos;s Attendance</p>
            <p className="mt-0.5 truncate text-sm font-extrabold text-slate-900">
              {!hasHomeroom
                ? 'N/A (Subject Teacher)'
                : isMarked
                ? `${presentCount} Present • ${absentCount} Absent`
                : `Pending • ${activeClassLabel}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
            <BookOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">My Mapped Sections</p>
            <p className="mt-0.5 truncate text-sm font-extrabold text-slate-900">
              {dashboard.mappedSubjects.length} Mapping
              {dashboard.mappedSubjects.length === 1 ? '' : 's'}
              {uniqueSubjects.length > 0 ? ` (${uniqueSubjects[0]})` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Calendar className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Upcoming Schedule</p>
            <p className="mt-0.5 truncate text-sm font-extrabold text-slate-900">
              {dashboard.activeExam ? dashboard.activeExam.name : 'No Active Exam'}{' '}
              <span className="text-xs font-medium text-slate-400">• Read-Only</span>
            </p>
          </div>
        </div>
      </section>

      {/* Raise Request Panel */}
      <RaiseRequestPanel />

      {/* 4. Class Teacher / Acting Cover: Morning Attendance Hero + Roll-Call Grid */}
      {hasHomeroom && (
        <section
          data-testid="teacher-attendance-section"
          className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs"
        >
          {/* Dark Slate Hero Header (matching preview hierarchy in Slate + Orange) */}
          <div className="bg-slate-900 p-5 text-white">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  {isActing ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                      <Clock className="h-3 w-3" />
                      Acting Cover{actingUntil ? ` • Until ${actingUntil}` : ''}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/40 bg-orange-500/20 px-2.5 py-0.5 text-[11px] font-bold text-orange-200">
                      Homeroom {activeClassLabel}
                    </span>
                  )}
                  <span className="text-xs font-medium text-slate-400">
                    {attendanceRows.length} Students
                  </span>
                </div>
                <h2 className="text-lg font-extrabold tracking-tight">
                  Mark Morning Attendance
                </h2>
                <p className="text-xs text-slate-300">
                  Everyone defaults to <span className="font-bold text-emerald-300">PRESENT</span>. Tap absent or leave students and save. Rusticated students are locked.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                    isMarked
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'bg-orange-500/20 text-orange-200'
                  }`}
                >
                  {isMarked ? 'Marked' : 'Not Marked Yet'}
                </span>
                <button
                  type="button"
                  onClick={openConsolidatedModal}
                  data-testid="open-consolidated-btn"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-700"
                >
                  <Table className="h-3.5 w-3.5 text-orange-400" />
                  Consolidated Sheet
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-4 p-4 sm:p-5">
            {teacherSuspended && (
              <div
                data-testid="teacher-suspended-banner"
                className="flex items-start gap-2.5 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                <div>
                  <p className="font-extrabold">Account Suspended — Attendance Locked</p>
                  <p className="text-xs">
                    {teacherSuspensionReason ||
                      'You are temporarily suspended by the Principal and cannot mark attendance for this date.'}
                  </p>
                </div>
              </div>
            )}

            {savedBanner && (
              <div
                data-testid="attendance-saved-banner"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800"
              >
                {savedBanner}
              </div>
            )}

            {errorBanner && (
              <div
                data-testid="attendance-error-banner"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800"
              >
                {errorBanner}
              </div>
            )}

            {/* Live Counts */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold sm:text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-emerald-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Present: {presentCount}
                </span>
                <span className="inline-flex items-center gap-1.5 text-red-600">
                  <span className="h-2 w-2 rounded-full bg-red-500" />
                  Absent: {absentCount}
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-600">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Leave: {leaveCount}
                </span>
                {rusticatedCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <Lock className="h-3.5 w-3.5" />
                    Rusticated: {rusticatedCount}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleSaveAttendance}
                disabled={savingAtt || eligible.length === 0 || teacherSuspended}
                data-testid="save-attendance-btn"
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingAtt ? 'Saving...' : 'Save Attendance'}
              </button>
            </div>

            {/* Tap Grid */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {attendanceRows.map((st) => {
                const locked = Boolean(st.isRusticated);
                const isPresent = st.status === 'PRESENT';
                const isAbsent = st.status === 'ABSENT';
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={teacherSuspended || locked}
                    onClick={() => !teacherSuspended && !locked && toggleStudent(st.id)}
                    data-testid={`attendance-toggle-${st.admission_no}`}
                    className={`flex min-h-[62px] items-center justify-between gap-2 rounded-2xl border p-3 text-left transition active:scale-[0.98] disabled:cursor-not-allowed ${
                      locked
                        ? 'border-red-200 bg-slate-100 opacity-85'
                        : isPresent
                        ? 'border-emerald-200/90 bg-white hover:border-emerald-300'
                        : isAbsent
                        ? 'border-red-300 bg-red-50/90'
                        : 'border-amber-300 bg-amber-50/90'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-extrabold text-slate-700">
                        {st.roll_no}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {st.full_name}
                        </p>
                        <p className="truncate font-mono text-[10px] text-slate-400">
                          {st.admission_no}
                        </p>
                      </div>
                    </div>

                    {locked ? (
                      <span
                        data-testid={`attendance-rusticated-badge-${st.admission_no}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-red-600 px-2 py-1 text-[10px] font-bold text-white"
                      >
                        <Lock className="h-3 w-3" />
                        Rusticated
                      </span>
                    ) : (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-bold ${
                          isPresent
                            ? 'bg-emerald-100 text-emerald-800'
                            : isAbsent
                            ? 'bg-red-600 text-white'
                            : 'bg-amber-500 text-white'
                        }`}
                      >
                        {isPresent && <Check className="h-3 w-3" />}
                        {isAbsent && <X className="h-3 w-3" />}
                        {!isPresent && !isAbsent && <Clock className="h-3 w-3" />}
                        {st.status}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 5. My Subjects & Marks Entry (ALL Teachers) */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              My Subjects &amp; Marks Entry
            </h2>
            <p className="text-xs text-slate-500">
              Strictly limited to the sections and subjects personally mapped to you.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-[11px] font-bold text-orange-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Editable Drafts
          </span>
        </div>

        {dashboard.mappedSubjects.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            No subject mappings assigned yet. Contact the Admin Clerk.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {dashboard.mappedSubjects.map((m) => (
              <div
                key={m.id}
                data-testid={`subject-card-${m.className}-${m.section}-${m.subjectName}`}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 transition hover:border-orange-300"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">
                      {m.classLabel}
                    </span>
                    <span
                      className={`text-[11px] font-bold ${
                        m.statusLabel === 'Completed'
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {m.statusLabel}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-sm font-extrabold text-slate-900">
                    {m.subjectName}
                  </h3>
                  <p className="text-xs text-slate-500">{m.studentCount} students</p>
                </div>
                <button
                  type="button"
                  onClick={() => openMarksModal(m)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800 transition hover:border-orange-600 hover:bg-orange-600 hover:text-white"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Enter Draft Marks
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 6. Bottom Section: My Class Students (Homeroom) OR Recent Notices (Subject Only) */}
      {hasHomeroom && dashboard.homeroom ? (
        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <Users className="h-4 w-4 text-orange-600" />
                My Class Students ({activeClassLabel})
              </h2>
              <p className="text-xs text-slate-500">
                Tap &quot;View 360°&quot; for read-only parent contact and YTD attendance.
              </p>
            </div>
            <Link
              href="/students"
              className="text-xs font-bold text-orange-600 hover:underline"
            >
              Open Full Roster
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {dashboard.homeroom.students.slice(0, 10).map((st) => (
              <div
                key={st.id}
                className="flex items-center justify-between gap-3 px-5 py-3 transition hover:bg-slate-50"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                      st.isRusticated
                        ? 'bg-red-100 text-red-700'
                        : 'bg-slate-100 text-slate-900'
                    }`}
                  >
                    {String(st.rollNo).padStart(2, '0')}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-slate-900">
                        {st.fullName}
                      </span>
                      {st.isRusticated && (
                        <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                          Rusticated
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      YTD Attendance:{' '}
                      <span
                        className={`font-bold ${
                          st.ytdPercentage < 75 ? 'text-red-600' : 'text-emerald-700'
                        }`}
                      >
                        {st.ytdPercentage}%
                      </span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerStudentId(st.id)}
                  data-testid={`view-student-360-${st.admissionNo}`}
                  className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-800 transition hover:bg-slate-900 hover:text-white"
                >
                  View 360°
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section
          data-testid="teacher-recent-notices"
          className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs"
        >
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Megaphone className="h-4 w-4 text-orange-600" />
              Recent School Notices
            </h2>
            <p className="text-xs text-slate-500">
              Announcements and updates from the Principal.
            </p>
          </div>
          {dashboard.notices.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">No recent notices.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {dashboard.notices.map((n) => (
                <div
                  key={n.id}
                  className="flex items-start justify-between gap-3 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <div className="mb-1 flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          n.priority === 'URGENT'
                            ? 'bg-red-100 text-red-700'
                            : n.priority === 'IMPORTANT'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-orange-50 text-orange-700'
                        }`}
                      >
                        {n.priority}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {n.audience.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900">{n.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{n.body}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {new Date(n.publishedAt).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* MODAL: Read-Only Consolidated Marksheet */}
      {consOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs animate-backdrop-in sm:items-center sm:p-4">
          <div
            data-testid="consolidated-marksheet-modal"
            className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl animate-modal-in sm:max-w-4xl sm:rounded-2xl"
          >
            <div className="flex shrink-0 items-center justify-between bg-slate-900 px-5 py-4 text-white">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-extrabold">
                    {activeClassLabel} Consolidated Marksheet
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-700 px-2 py-0.5 text-[10px] font-bold text-slate-200">
                    <Lock className="h-3 w-3" /> Read-Only
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-300">
                  Other teachers&apos; subjects are locked for academic integrity.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConsOpen(false)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4 sm:p-5">
              {consLoading || !consData ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  Loading consolidated marksheet...
                </p>
              ) : (
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-bold uppercase text-slate-500">
                      <th className="py-2.5 pr-4">Student</th>
                      {consData.subjects.map((sub) => (
                        <th key={sub.id} className="px-3 py-2.5 text-center">
                          <span className="inline-flex items-center gap-1">
                            {!sub.isEditableByMe && <Lock className="h-3 w-3" />}
                            {sub.name}
                            {sub.isEditableByMe && (
                              <span className="font-normal text-orange-600">(You)</span>
                            )}
                          </span>
                        </th>
                      ))}
                      <th className="py-2.5 pl-3 text-right">Total (%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {consData.rows.map((row) => (
                      <tr key={row.studentId} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap py-2.5 pr-4 font-bold text-slate-900">
                          {String(row.rollNo).padStart(2, '0')}. {row.fullName}
                        </td>
                        {consData.subjects.map((sub) => {
                          const cell = row.subjectMarks[sub.id];
                          return (
                            <td
                              key={sub.id}
                              className={`px-3 py-2.5 text-center ${
                                sub.isEditableByMe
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
                        <td className="py-2.5 pl-3 text-right font-extrabold text-slate-900">
                          {row.totalObtained}{' '}
                          <span className="text-xs font-medium text-slate-500">
                            ({row.percentage}%)
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
              <span className="flex items-center gap-1.5 text-xs text-slate-500">
                <Info className="h-3.5 w-3.5 text-orange-600" />
                Missing marks? Remind the Subject Teacher or Admin Clerk.
              </span>
              <button
                type="button"
                onClick={() => setConsOpen(false)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Inline Draft Marks Entry (My Subject Only) */}
      {marksTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs animate-backdrop-in sm:items-center sm:p-4">
          <div
            data-testid="teacher-marks-modal"
            className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl animate-modal-in sm:max-w-xl sm:rounded-2xl"
          >
            <div className="flex shrink-0 items-center justify-between bg-slate-900 px-5 py-4 text-white">
              <div>
                <h2 className="text-base font-extrabold">
                  Enter Marks • {marksTarget.subjectName} ({marksTarget.classLabel})
                </h2>
                <p className="mt-0.5 text-xs text-slate-300">
                  {dashboard.activeExam?.name} • Max Marks: {marksTarget.maxMarks} (Draft only until Principal publishes)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMarksTarget(null)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
              {marksLoading ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  Loading student list...
                </p>
              ) : (
                marksStudents.map((st) => {
                  const val = marksValues[st.id] ?? '';
                  const pct =
                    val !== '' && !Number.isNaN(Number(val))
                      ? Math.round((Number(val) / marksTarget.maxMarks) * 100)
                      : null;
                  return (
                    <div
                      key={st.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {String(st.roll_no).padStart(2, '0')}. {st.full_name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {pct !== null ? `${pct}%` : 'Not entered'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={marksTarget.maxMarks}
                          value={val}
                          onChange={(e) =>
                            setMarksValues((prev) => ({
                              ...prev,
                              [st.id]: e.target.value,
                            }))
                          }
                          className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center text-sm font-bold outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                        />
                        <span className="text-xs font-medium text-slate-400">
                          / {marksTarget.maxMarks}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setMarksTarget(null)}
                className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={marksSaving}
                onClick={handleSaveSubjectMarks}
                data-testid="save-draft-marks-btn"
                className="rounded-xl bg-orange-600 px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-50"
              >
                {marksSaving ? 'Saving...' : 'Save Draft Marks'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Read-Only Student 360° Drawer */}
      <Student360Drawer
        studentId={drawerStudentId}
        userRole="TEACHER"
        onClose={() => setDrawerStudentId(null)}
      />
    </div>
  );
}
