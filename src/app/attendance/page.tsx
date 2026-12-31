'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { Check, X, Clock, Save } from 'lucide-react';

type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LEAVE';

interface ClassItem {
  id: string;
  name: string;
  section: string;
}

interface AttendanceStudent {
  id: string;
  roll_no: number;
  admission_no: string;
  full_name: string;
  share_token: string;
  status: AttendanceStatus;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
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
  const [date, setDate] = useState(todayIsoDate());
  const [students, setStudents] = useState<AttendanceStudent[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [isMarked, setIsMarked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      const [meRes, clsRes] = await Promise.all([
        fetch('/api/auth/me'),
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
      const cls = await clsRes.json();
      setSchool(me.school);
      setUser(me.user);
      const list: ClassItem[] = cls.classes || [];
      setClasses(list);
      const paramClass = searchParams.get('classId');
      if (paramClass && list.some((c) => c.id === paramClass)) {
        setClassId(paramClass);
      } else if (list.length > 0) {
        setClassId(list[0].id);
      } else {
        setLoadingStudents(false);
      }
    }
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!classId || !date) return;
    let cancelled = false;
    fetch(`/api/attendance?classId=${classId}&date=${date}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        setSavedBanner(null);
        setStudents(data.students || []);
        setIsMarked(Boolean(data.isMarked));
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
        s.id === studentId ? { ...s, status: NEXT_STATUS[s.status] } : s
      )
    );
    setSavedBanner(null);
  }

  async function handleSave() {
    if (!classId || students.length === 0) return;
    setSaving(true);
    setSavedBanner(null);
    try {
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classId,
          date,
          entries: students.map((s) => ({
            studentId: s.id,
            status: s.status,
          })),
        }),
      });
      if (res.ok) {
        setIsMarked(true);
        setSavedBanner(`Saved attendance for ${students.length} students!`);
      }
    } finally {
      setSaving(false);
    }
  }

  const isViewOnly = user?.role === 'ADMIN_CLERK';
  const presentCount = students.filter((s) => s.status === 'PRESENT').length;
  const absentCount = students.filter((s) => s.status === 'ABSENT').length;
  const leaveCount = students.filter((s) => s.status === 'LEAVE').length;

  return (
    <AppShell
      schoolName={school?.name}
      schoolCode={school?.code}
      userName={user?.fullName}
      userRole={user?.role}
      userLoginCode={user?.loginCode}
    >
      {isViewOnly && (
        <div
          data-testid="attendance-view-only-banner"
          className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800"
        >
          View Only: Admin Clerks can inspect attendance status; only Teachers and the School Owner can mark attendance.
        </div>
      )}
      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            Fast Daily Attendance
          </h1>
          <p className="text-sm text-slate-500">
            All students default to Present. Tap only absent or leave students.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2 sm:flex sm:flex-wrap">
          <select
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            data-testid="attendance-class-select"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 shadow-xs outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100 sm:w-auto"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} - {c.section}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            data-testid="attendance-date-input"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 shadow-xs outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100 sm:w-auto"
          />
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
            const isPresent = st.status === 'PRESENT';
            const isAbsent = st.status === 'ABSENT';
            return (
              <button
                key={st.id}
                type="button"
                disabled={isViewOnly}
                onClick={() => !isViewOnly && toggleStudent(st.id)}
                data-testid={`attendance-toggle-${st.admission_no}`}
                className={`flex min-h-[64px] items-center justify-between gap-2 rounded-2xl border p-3.5 text-left shadow-xs transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-80 ${
                  isPresent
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
                    </p>
                  </div>
                </div>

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
              </button>
            );
          })}
        </div>
      )}

      {/* Sticky Save Bar */}
      {!isViewOnly && (
        <div className="fixed bottom-16 left-0 right-0 z-20 border-t border-slate-200/90 bg-white/95 px-4 py-2.5 shadow-[0_-4px_12px_-4px_rgba(15,23,42,0.06)] backdrop-blur-md md:bottom-0">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-600 sm:text-sm">
              {students.length} students • {presentCount} Present
            </span>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || students.length === 0}
              data-testid="save-attendance-btn"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 active:scale-[0.98] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Attendance'}
            </button>
          </div>
        </div>
      )}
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
