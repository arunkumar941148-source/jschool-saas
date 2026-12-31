'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Phone,
  UserRound,
  CalendarCheck,
  Award,
  FileDown,
  Wallet,
  Users,
  Sparkles,
  ShieldAlert,
  RotateCcw,
} from 'lucide-react';

interface StudentProfileData {
  student: {
    id: string;
    fullName: string;
    admissionNo: string;
    rollNo: number;
    className: string;
    section: string;
    loginCode: string | null;
    isActive: boolean;
  };
  rustication: {
    status: 'ACTIVE' | 'SUSPENDED' | 'RUSTICATED';
    isPermanentlyRusticated: boolean;
    from: string | null;
    to: string | null;
    reason: string | null;
  };
  parent: {
    userId: string | null;
    name: string;
    phone: string;
    loginCode: string | null;
    siblings: Array<{
      id: string;
      fullName: string;
      admissionNo: string;
      classLabel: string;
    }>;
  };
  attendance: {
    academicYear: string;
    todayStatus: string | null;
    ytdPercentage: number;
    presentDays: number;
    absentDays: number;
    leaveDays: number;
    totalDays: number;
  };
  praises: Array<{
    id: string;
    title: string;
    message: string;
    givenByName: string;
    createdAt: string;
  }>;
  exams: Array<{
    id: string;
    name: string;
    academicYear: string;
    result: {
      totalObtained: number;
      totalMax: number;
      percentage: number;
      grade: string;
    };
  }>;
  feeModule: {
    enabled: boolean;
    statusLabel: string;
  };
}

interface Student360DrawerProps {
  studentId: string | null;
  userRole?: string;
  onClose: () => void;
  onSelectStudent?: (id: string) => void;
  onUpdated?: () => void;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function Student360Drawer({
  studentId,
  userRole,
  onClose,
  onSelectStudent,
  onUpdated,
}: Student360DrawerProps) {
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canManage =
    userRole === 'SCHOOL_OWNER' || userRole === 'SUPER_ADMIN';

  // Praise form
  const [praiseTitle, setPraiseTitle] = useState('');
  const [praiseMessage, setPraiseMessage] = useState('');
  const [praiseSubmitting, setPraiseSubmitting] = useState(false);
  const [praiseFeedback, setPraiseFeedback] = useState<string | null>(null);

  // Rustication form
  const [rustMode, setRustMode] = useState<'TEMPORARY' | 'PERMANENT'>('TEMPORARY');
  const [rustFrom, setRustFrom] = useState('');
  const [rustTo, setRustTo] = useState('');
  const [rustReason, setRustReason] = useState('');
  const [rustSubmitting, setRustSubmitting] = useState(false);
  const [rustFeedback, setRustFeedback] = useState<string | null>(null);
  const [rustError, setRustError] = useState<string | null>(null);

  async function refreshProfile(id: string) {
    const res = await fetch(`/api/students/${id}/profile`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load profile');
    setProfile(data as StudentProfileData);
    setError(null);
  }

  useEffect(() => {
    if (!studentId) return;
    let cancelled = false;
    fetch(`/api/students/${studentId}/profile`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load profile');
        return data as StudentProfileData;
      })
      .then((data) => {
        if (!cancelled) {
          setProfile(data);
          setRustFrom((prev) => prev || todayIso());
          setRustTo((prev) => prev || todayIso());
          setError(null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load profile');
          setProfile(null);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  async function handleGivePraise(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !praiseTitle.trim() || !praiseMessage.trim()) return;
    setPraiseSubmitting(true);
    setPraiseFeedback(null);
    try {
      const res = await fetch('/api/praises', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientType: 'STUDENT',
          studentId: profile.student.id,
          title: praiseTitle.trim(),
          message: praiseMessage.trim(),
        }),
      });
      if (res.ok) {
        setPraiseTitle('');
        setPraiseMessage('');
        setPraiseFeedback('Praise sent to Student & Parent portals.');
        await refreshProfile(profile.student.id);
      }
    } finally {
      setPraiseSubmitting(false);
    }
  }

  async function handleRusticateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setRustSubmitting(true);
    setRustFeedback(null);
    setRustError(null);
    try {
      const res = await fetch(`/api/students/${profile.student.id}/rusticate`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: rustMode,
          from: rustMode === 'TEMPORARY' ? rustFrom : undefined,
          to: rustMode === 'TEMPORARY' ? rustTo : undefined,
          reason: rustReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRustError(data.error || 'Failed to update rustication');
        return;
      }
      setRustReason('');
      setRustFeedback(
        rustMode === 'PERMANENT'
          ? 'Student permanently rusticated.'
          : 'Temporary rustication applied for selected dates.'
      );
      await refreshProfile(profile.student.id);
      onUpdated?.();
    } finally {
      setRustSubmitting(false);
    }
  }

  async function handleReinstate() {
    if (!profile) return;
    setRustSubmitting(true);
    setRustFeedback(null);
    setRustError(null);
    try {
      const res = await fetch(`/api/students/${profile.student.id}/rusticate`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'REINSTATE' }),
      });
      if (res.ok) {
        setRustFeedback('Student reinstated to Active status.');
        await refreshProfile(profile.student.id);
        onUpdated?.();
      }
    } finally {
      setRustSubmitting(false);
    }
  }

  if (!studentId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        data-testid="student-360-drawer"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-white shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
              Student 360° Profile
            </p>
            <h2 className="text-base font-extrabold text-slate-900">
              {profile?.student.fullName ?? 'Loading...'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="student-360-close"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
            aria-label="Close student profile"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 p-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {loading || (!profile && !error) ? (
            <p className="text-sm text-slate-500">Loading student profile...</p>
          ) : null}

          {profile && (
            <>
              {/* Active Rustication Banner */}
              {profile.rustication.status !== 'ACTIVE' && (
                <div
                  data-testid="student-360-rustication-banner"
                  className="rounded-2xl border border-red-300 bg-red-50 p-4 text-xs text-red-800"
                >
                  <p className="font-extrabold uppercase tracking-wider">
                    {profile.rustication.isPermanentlyRusticated
                      ? 'Permanently Rusticated'
                      : 'Temporarily Suspended / Rusticated'}
                  </p>
                  {profile.rustication.reason && (
                    <p className="mt-1 font-medium">{profile.rustication.reason}</p>
                  )}
                  {profile.rustication.from && profile.rustication.to && (
                    <p className="mt-0.5 font-mono text-[11px]">
                      {profile.rustication.from.slice(0, 10)} →{' '}
                      {profile.rustication.to.slice(0, 10)}
                    </p>
                  )}
                </div>
              )}

              {/* Basic Details */}
              <section className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <UserRound className="h-3.5 w-3.5 text-orange-600" />
                  Basic Details
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-slate-400">Class</dt>
                    <dd className="font-bold text-slate-900">
                      {profile.student.className} - {profile.student.section}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Roll No</dt>
                    <dd className="font-bold text-slate-900">
                      {profile.student.rollNo}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Admission No</dt>
                    <dd className="font-mono font-semibold text-slate-800">
                      {profile.student.admissionNo}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Login Code</dt>
                    <dd className="font-mono font-bold text-emerald-700">
                      {profile.student.loginCode ?? 'Not issued'}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Parent Contact Details */}
              <section
                data-testid="student-360-parent"
                className="rounded-2xl border border-blue-200/70 bg-blue-50/40 p-4"
              >
                <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-700">
                  <Users className="h-3.5 w-3.5" />
                  Parent / Guardian
                </div>
                <p className="text-sm font-bold text-slate-900">
                  {profile.parent.name}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs">
                  <a
                    href={`tel:${profile.parent.phone}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-blue-700 ring-1 ring-blue-200 transition hover:bg-blue-100"
                  >
                    <Phone className="h-3 w-3" />
                    {profile.parent.phone}
                  </a>
                  {profile.parent.loginCode && (
                    <span className="font-mono font-bold text-slate-600">
                      ID: {profile.parent.loginCode}
                    </span>
                  )}
                </div>

                {profile.parent.siblings.length > 0 && (
                  <div className="mt-3 border-t border-blue-200/60 pt-2.5">
                    <p className="mb-1.5 text-[11px] font-bold text-slate-500">
                      Linked Siblings
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {profile.parent.siblings.map((sib) => (
                        <button
                          key={sib.id}
                          type="button"
                          onClick={() => onSelectStudent?.(sib.id)}
                          className="rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-orange-50 hover:text-orange-700"
                        >
                          {sib.fullName} ({sib.classLabel})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Today & YTD Attendance */}
              <section
                data-testid="student-360-attendance"
                className="rounded-2xl border border-slate-200/80 bg-white p-4"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <CalendarCheck className="h-3.5 w-3.5 text-emerald-600" />
                    Attendance ({profile.attendance.academicYear})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      Today: {profile.attendance.todayStatus ?? 'Unmarked'}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-extrabold ${
                        profile.attendance.ytdPercentage < 75
                          ? 'bg-red-100 text-red-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {profile.attendance.ytdPercentage}% YTD
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-emerald-50 p-2">
                    <p className="text-base font-black text-emerald-700">
                      {profile.attendance.presentDays}
                    </p>
                    <p className="text-emerald-800/80">Present</p>
                  </div>
                  <div className="rounded-xl bg-red-50 p-2">
                    <p className="text-base font-black text-red-700">
                      {profile.attendance.absentDays}
                    </p>
                    <p className="text-red-800/80">Absent</p>
                  </div>
                  <div className="rounded-xl bg-amber-50 p-2">
                    <p className="text-base font-black text-amber-700">
                      {profile.attendance.leaveDays}
                    </p>
                    <p className="text-amber-800/80">Leave</p>
                  </div>
                </div>
              </section>

              {/* Published Marksheets */}
              <section
                data-testid="student-360-exams"
                className="rounded-2xl border border-slate-200/80 bg-white p-4"
              >
                <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <Award className="h-3.5 w-3.5 text-orange-600" />
                  Published Marksheets
                </div>
                {profile.exams.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No published exams available yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {profile.exams.map((ex) => (
                      <div
                        key={ex.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3"
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            {ex.name}
                          </p>
                          <p className="text-xs font-semibold text-orange-600">
                            {ex.result.totalObtained}/{ex.result.totalMax} •{' '}
                            {ex.result.percentage}% (Grade {ex.result.grade})
                          </p>
                        </div>
                        <a
                          href={`/api/marks/pdf?examId=${ex.id}&studentId=${profile.student.id}`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-700 ring-1 ring-orange-200 hover:bg-orange-100"
                        >
                          <FileDown className="h-3.5 w-3.5" />
                          PDF
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Praise / Appreciation */}
              <section className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  Praise &amp; Appreciation ({profile.praises.length})
                </div>

                {canManage && (
                  <form onSubmit={handleGivePraise} className="mb-3 space-y-2">
                    <input
                      type="text"
                      placeholder="Badge title (e.g., Best Attendance)"
                      value={praiseTitle}
                      onChange={(e) => setPraiseTitle(e.target.value)}
                      data-testid="student-praise-title"
                      className="min-h-[38px] w-full rounded-xl border border-emerald-200 bg-white px-3 text-xs outline-none focus:border-emerald-500"
                    />
                    <textarea
                      rows={2}
                      placeholder="Message visible to student & parent..."
                      value={praiseMessage}
                      onChange={(e) => setPraiseMessage(e.target.value)}
                      data-testid="student-praise-message"
                      className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-500"
                    />
                    {praiseFeedback && (
                      <p
                        data-testid="student-praise-success"
                        className="text-xs font-semibold text-emerald-700"
                      >
                        {praiseFeedback}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={
                        praiseSubmitting ||
                        !praiseTitle.trim() ||
                        !praiseMessage.trim()
                      }
                      data-testid="student-praise-submit"
                      className="inline-flex min-h-[36px] items-center justify-center rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {praiseSubmitting ? 'Sending...' : 'Give Praise'}
                    </button>
                  </form>
                )}

                {profile.praises.length === 0 ? (
                  <p className="text-xs text-slate-500">No praises recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {profile.praises.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-xl bg-white p-2.5 text-xs ring-1 ring-emerald-200/60"
                      >
                        <p className="font-bold text-slate-900">{p.title}</p>
                        <p className="mt-0.5 text-slate-600">{p.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Rusticate / Suspend Student (Owner Only) */}
              {canManage && (
                <section className="rounded-2xl border border-red-200/80 bg-red-50/30 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-red-700">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Rusticate / Suspend Student
                    </span>
                    {profile.rustication.status !== 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={handleReinstate}
                        disabled={rustSubmitting}
                        data-testid="student-reinstate-btn"
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reinstate
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleRusticateSubmit} className="space-y-2">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setRustMode('TEMPORARY')}
                        data-testid="student-rust-mode-temp"
                        className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                          rustMode === 'TEMPORARY'
                            ? 'border-amber-400 bg-amber-100 text-amber-900'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        Temporary
                      </button>
                      <button
                        type="button"
                        onClick={() => setRustMode('PERMANENT')}
                        data-testid="student-rust-mode-perm"
                        className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                          rustMode === 'PERMANENT'
                            ? 'border-red-400 bg-red-100 text-red-900'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        Permanent
                      </button>
                    </div>

                    {rustMode === 'TEMPORARY' && (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[11px] font-semibold text-slate-600">
                          From
                          <input
                            type="date"
                            value={rustFrom}
                            onChange={(e) => setRustFrom(e.target.value)}
                            data-testid="student-rust-from"
                            className="mt-1 min-h-[36px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs"
                          />
                        </label>
                        <label className="text-[11px] font-semibold text-slate-600">
                          To
                          <input
                            type="date"
                            value={rustTo}
                            onChange={(e) => setRustTo(e.target.value)}
                            data-testid="student-rust-to"
                            className="mt-1 min-h-[36px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs"
                          />
                        </label>
                      </div>
                    )}

                    <input
                      type="text"
                      placeholder="Reason for rustication/suspension..."
                      value={rustReason}
                      onChange={(e) => setRustReason(e.target.value)}
                      data-testid="student-rust-reason"
                      className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-red-500"
                    />

                    {rustError && (
                      <p className="text-xs font-semibold text-red-700">
                        {rustError}
                      </p>
                    )}
                    {rustFeedback && (
                      <p
                        data-testid="student-rust-success"
                        className="text-xs font-semibold text-emerald-700"
                      >
                        {rustFeedback}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={rustSubmitting}
                      data-testid="student-rust-submit"
                      className={`inline-flex min-h-[36px] items-center justify-center rounded-xl px-3.5 text-xs font-bold text-white disabled:opacity-50 ${
                        rustMode === 'PERMANENT'
                          ? 'bg-red-600 hover:bg-red-700'
                          : 'bg-amber-600 hover:bg-amber-700'
                      }`}
                    >
                      {rustSubmitting
                        ? 'Saving...'
                        : rustMode === 'PERMANENT'
                        ? 'Confirm Permanent Rustication'
                        : 'Apply Temporary Suspension'}
                    </button>
                  </form>
                </section>
              )}

              {/* Fee Status Gate */}
              <section className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4">
                <div className="flex items-start gap-2.5">
                  <Wallet className="mt-0.5 h-4 w-4 text-slate-400" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Fee Status
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {profile.feeModule.statusLabel}
                    </p>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
