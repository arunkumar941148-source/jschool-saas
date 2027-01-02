'use client';

import React, { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import {
  Check,
  X,
  Clock,
  Save,
  ShieldAlert,
  Lock,
  ArrowLeft,
  BookOpen,
} from 'lucide-react';

type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LEAVE';

interface ClassItem {
  id: string;
  name: string;
  section: string;
  isHomeroom?: boolean;
  isActing?: boolean;
  actingUntil?: string | null;
}

interface AttendanceStudent {
  id: string;
  roll_no: number;
  admission_no: string;
  full_name: string;
  share_token: string;
  status: AttendanceStatus;
  isRusticated?: boolean;
  isPermanentlyRusticated?: boolean;
  rusticationReason?: string | null;
}

function todayIstIsoDate(): string {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

const NEXT_STATUS: Record<AttendanceStatus, AttendanceStatus> = {
  PRESENT: 'ABSENT',
  ABSENT: 'LEAVE',
  LEAVE: 'PRESENT',
};

function AttendanceSkeleton() {
  return (
    <AppShell>
      <div className="animate-pulse">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="space-y-2">
            <div className="h-6 w-48 rounded-md bg-slate-200" />
            <div className="h-4 w-72 rounded bg-slate-100" />
          </div>
          <div className="flex gap-2">
            <div className="h-11 w-36 rounded-xl bg-slate-200" />
            <div className="h-11 w-36 rounded-xl bg-slate-200" />
          </div>
        </div>
        <div className="mb-4 h-12 rounded-2xl bg-white shadow-sm" />
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-16 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs"
            />
          ))}
        </div>
      </div>
    </AppShell>
  );
}

function AttendanceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [school, setSchool] = useState<{ name: string; code: string } | null>(null);
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [classId, setClassId] = useState('');
  const [date, setDate] = useState(todayIstIsoDate());
  const [students, setStudents] = useState<AttendanceStudent[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [isMarked, setIsMarked] = useState(false);
  const [isActing, setIsActing] = useState(false);
  const [actingUntil, setActingUntil] = useState<string | null>(null);
  const [teacherSuspended, setTeacherSuspended] = useState(false);
  const [teacherSuspensionReason, setTeacherSuspensionReason] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      const meRes = await fetch('/api/auth/me');
      if (meRes.status === 401) {
        router.push('/login');
        return;
      }
      const me = await meRes.json();
      if (me.user.role === 'PARENT' || me.user.role === 'STUDENT') {
        window.location.replace(me.homeRoute || '/login');
        return;
      }
      const clsRes = await fetch('/api/classes');
      const cls = await clsRes.json();
      setSchool(me.school);
      setUser(me.user);
      const rawList: ClassItem[] = cls.classes || [];
      // Teachers only take attendance for classes where they are active Class Teacher (permanent or acting)
      const list =
        me.user.role === 'TEACHER'
          ? rawList.filter((c) => Boolean(c.isHomeroom))
          : rawList;
      setClasses(list);
      const paramClass = searchParams.get('classId');
      if (paramClass && list.some((c) => c.id === paramClass)) {
        setClassId(paramClass);
      } else if (list.length > 0) {
        setClassId(list[0].id);
      } else {
        setLoadingStudents(false);
      }
      setLoadingInit(false);
    }
    void init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!classId || !date) return;
    let cancelled = false;
    fetch(`/api/attendance?classId=${classId}&date=${date}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        setSavedBanner(null);
        setErrorBanner(null);
        if (!data) {
          setStudents([]);
          setIsMarked(false);
          return;
        }
        setStudents(data.students || []);
        setIsMarked(Boolean(data.isMarked));
        setIsActing(Boolean(data.isActing));
        setActingUntil(data.actingUntil ?? null);
        setTeacherSuspended(Boolean(data.teacherSuspended));
        setTeacherSuspensionReason(data.teacherSuspensionReason ?? null);
      })
      .finally(() => {
        if (!cancelled) setLoadingStudents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [classId, date]);

  function toggleStudent(studentId: string) {
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId && !s.isRusticated
          ? { ...s, status: NEXT_STATUS[s.status] }
          : s
      )
    );
    setSavedBanner(null);
  }

  async function handleSave() {
    const eligibleStudents = students.filter((s) => !s.isRusticated);
    if (!classId || eligibleStudents.length === 0 || teacherSuspended) return;
    setSaving(true);
    setSavedBanner(null);
    setErrorBanner(null);
    try {
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classId,
          date,
          entries: eligibleStudents.map((s) => ({
            studentId: s.id,
            status: s.status,
          })),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setIsMarked(true);
        setSavedBanner(`Saved attendance for ${eligibleStudents.length} students!`);
      } else {
        setErrorBanner(data.error || 'Failed to save attendance');
      }
    } finally {
      setSaving(false);
    }
  }

  const eligible = students.filter((s) => !s.isRusticated);
  const rusticatedCount = students.length - eligible.length;
  const presentCount = eligible.filter((s) => s.status === 'PRESENT').length;
  const absentCount = eligible.filter((s) => s.status === 'ABSENT').length;
  const leaveCount = eligible.filter((s) => s.status === 'LEAVE').length;

  // Subject Teacher Only empty state
  if (!loadingInit && user?.role === 'TEACHER' && classes.length === 0) {
    return (
      <AppShell
        schoolName={school?.name}
        schoolCode={school?.code}
        userName={user?.fullName}
        userRole={user?.role}
        userLoginCode={user?.loginCode}
      >
        <div
          data-testid="subject-only-attendance-state"
          className="mx-auto mt-6 max-w-lg rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-xs"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
            <BookOpen className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-extrabold text-slate-900">
            Attendance Not Assigned
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            You are currently mapped as a Subject Teacher only. Morning attendance is taken by each class&apos;s active Homeroom or Acting Class Teacher.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/teacher"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Home
            </Link>
            <Link
              href="/sections"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
            >
              View Mapped Sections
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      schoolName={school?.name}
      schoolCode={school?.code}
      userName={user?.fullName}
      userRole={user?.role}
      userLoginCode={user?.loginCode}
    >
      {/* Teacher Suspension Banner */}
      {teacherSuspended && (
        <div
          data-testid="teacher-suspended-banner"
          className="mb-4 flex items-start gap-2.5 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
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

      {user?.role === 'ADMIN_CLERK' && (
        <div
          data-testid="attendance-clerk-fallback-banner"
          className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800"
        >
          Fallback Attendance Access: Admin Clerks can mark morning roll call whenever a Class Teacher is absent, suspended, or unassigned.
        </div>
      )}

      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              Morning Attendance
            </h1>
            {isActing && (
              <span
                data-testid="acting-cover-pill"
                className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800"
              >
                <Clock className="h-3 w-3" />
                Acting Cover{actingUntil ? ` • Until ${actingUntil}` : ''}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            All eligible students default to Present. Tap to cycle Absent or Leave. Rusticated students are locked automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user?.role === 'TEACHER' && classes.length <= 1 ? (
            <span
              data-testid="attendance-class-locked"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-sm font-bold text-slate-800"
            >
              <Lock className="h-3.5 w-3.5 text-slate-500" />
              {classes[0] ? `${classes[0].name} - ${classes[0].section}` : 'Class'}
            </span>
          ) : (
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              data-testid="attendance-class-select"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 shadow-xs outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100 sm:w-auto"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - {c.section}
                  {c.isActing ? ' (Acting)' : ''}
                </option>
              ))}
            </select>
          )}

          {user?.role === 'TEACHER' ? (
            <span
              data-testid="attendance-date-locked"
              title="Teachers can only mark today's attendance"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2 text-sm font-bold text-orange-800"
            >
              <Clock className="h-3.5 w-3.5 text-orange-600" />
              Today: {date}
            </span>
          ) : (
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              data-testid="attendance-date-input"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 shadow-xs outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100 sm:w-auto"
            />
          )}
        </div>
      </div>

      {/* Status Summary Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
        <div className="flex flex-wrap items-center gap-3 text-xs font-bold sm:gap-4 sm:text-sm">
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
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <Lock className="h-3.5 w-3.5" />
              Rusticated: {rusticatedCount}
            </span>
          )}
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-bold ${
            isMarked
              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/60'
              : 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-200/60'
          }`}
        >
          {isMarked ? 'Marked' : 'Not Marked Yet'}
        </span>
      </div>

      {savedBanner && (
        <div
          data-testid="attendance-saved-banner"
          className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 shadow-xs"
        >
          {savedBanner}
        </div>
      )}

      {errorBanner && (
        <div
          data-testid="attendance-error-banner"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 shadow-xs"
        >
          {errorBanner}
        </div>
      )}

      {/* Mobile-First Tap Grid */}
      {loadingStudents ? (
        <div className="mb-24 grid animate-pulse grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-[66px] rounded-2xl border border-slate-200/80 bg-white p-3.5"
            />
          ))}
        </div>
      ) : (
        <div className="mb-24 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {students.map((st) => {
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
                className={`flex min-h-[64px] items-center justify-between gap-2 rounded-2xl border p-3.5 text-left shadow-xs transition active:scale-[0.98] disabled:cursor-not-allowed ${
                  locked
                    ? 'border-red-200 bg-slate-100 opacity-85'
                    : isPresent
                    ? 'border-emerald-200/90 bg-white hover:border-emerald-300'
                    : isAbsent
                    ? 'border-red-300 bg-red-50/90'
                    : 'border-amber-300 bg-amber-50/90'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-extrabold text-slate-700">
                    {st.roll_no}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {st.full_name}
                    </p>
                    <p className="truncate font-mono text-[11px] text-slate-400">
                      {st.admission_no}
                      {locked && st.rusticationReason
                        ? ` • ${st.rusticationReason}`
                        : ''}
                    </p>
                  </div>
                </div>

                {locked ? (
                  <span
                    data-testid={`attendance-rusticated-badge-${st.admission_no}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-red-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xs"
                  >
                    <Lock className="h-3 w-3" />
                    Rusticated
                  </span>
                ) : (
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold shadow-xs ${
                      isPresent
                        ? 'bg-emerald-100 text-emerald-800'
                        : isAbsent
                        ? 'bg-red-600 text-white'
                        : 'bg-amber-500 text-white'
                    }`}
                  >
                    {isPresent && <Check className="h-3.5 w-3.5" />}
                    {isAbsent && <X className="h-3.5 w-3.5" />}
                    {!isPresent && !isAbsent && <Clock className="h-3.5 w-3.5" />}
                    {st.status}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Sticky Save Bar */}
      <div className="fixed bottom-16 left-0 right-0 z-20 border-t border-slate-200/90 bg-white/95 px-4 py-2.5 shadow-[0_-4px_12px_-4px_rgba(15,23,42,0.06)] backdrop-blur-md md:bottom-0">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <span className="text-xs font-semibold text-slate-600 sm:text-sm">
            {eligible.length} eligible • {presentCount} Present
            {rusticatedCount > 0 ? ` • ${rusticatedCount} Locked` : ''}
          </span>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || eligible.length === 0 || teacherSuspended}
            data-testid="save-attendance-btn"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 active:scale-[0.98] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Attendance'}
          </button>
        </div>
      </div>
    </AppShell>
  );
}

export default function AttendancePage() {
  return (
    <Suspense fallback={<AttendanceSkeleton />}>
      <AttendanceContent />
    </Suspense>
  );
}
