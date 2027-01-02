'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { StaffAttendanceCard } from '@/components/StaffAttendanceCard';
import { TodayPraiseStrip } from '@/components/TodayPraiseStrip';
import { ClassAssignmentsPanel } from '@/components/clerk/ClassAssignmentsPanel';
import {
  Users,
  FileSpreadsheet,
  KeyRound,
  Search,
  AlertCircle,
  Bell,
  Plus,
  Printer,
  CheckCircle2,
} from 'lucide-react';

interface DirectoryAccount {
  id: string;
  loginCode: string;
  fullName: string;
  phone: string | null;
  role: 'PARENT' | 'STUDENT';
  isActive: boolean;
  linkedStudents: Array<{
    id: string;
    fullName: string;
    admissionNo: string;
    classLabel: string;
  }>;
  lastPinReset: {
    at: string;
    byCode: string;
    byName: string;
  } | null;
}

interface DashboardSummary {
  school: { name: string; code: string; academic_year: string };
  stats: {
    totalStudents: number;
    totalClasses: number;
    todayMarkedCount: number;
    todayAttendancePct: number;
  };
  unmarkedClasses: Array<{
    id: string;
    name: string;
    section: string;
    studentCount: number;
  }>;
  notices: Array<{
    id: string;
    title: string;
    body: string;
    category?: string;
    published_at: string;
  }>;
}

interface ResetSlip {
  loginCode: string;
  fullName: string;
  role: string;
  newPin: string;
}

export default function ClerkDashboardPage() {
  const router = useRouter();
  const [userInfo, setUserInfo] = useState<{
    fullName: string;
    role: string;
    loginCode: string;
  } | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [accounts, setAccounts] = useState<DirectoryAccount[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [resetSlip, setResetSlip] = useState<ResetSlip | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [postingNotice, setPostingNotice] = useState(false);

  async function loadDashboard() {
    const [meRes, dashRes] = await Promise.all([
      fetch('/api/auth/me'),
      fetch('/api/dashboard'),
    ]);
    if (meRes.status === 401 || dashRes.status === 401) {
      router.push('/login');
      return;
    }
    const me = await meRes.json();
    if (
      me.user.role !== 'ADMIN_CLERK' &&
      me.user.role !== 'SCHOOL_OWNER' &&
      me.user.role !== 'SUPER_ADMIN'
    ) {
      router.push(me.homeRoute || '/login');
      return;
    }
    const dash = await dashRes.json();
    setUserInfo(me.user);
    setSummary(dash);
    setLoading(false);
  }

  async function loadDirectory(q = search, role = roleFilter) {
    const params = new URLSearchParams();
    if (q.trim()) params.set('search', q.trim());
    if (role) params.set('role', role);
    const res = await fetch(`/api/clerk/directory?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setAccounts(data.accounts || []);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      await Promise.resolve();
      if (!cancelled) {
        await Promise.all([loadDashboard(), loadDirectory('', '')]);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => loadDirectory(search, roleFilter), 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, roleFilter]);

  async function handleResetPin(account: DirectoryAccount) {
    setResettingId(account.id);
    setResetError(null);
    setResetSlip(null);
    try {
      const res = await fetch(`/api/clerk/users/${account.id}/reset-pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Clerk desk one-click PIN reset' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResetError(data.error || 'Failed to reset PIN');
      } else {
        setResetSlip({
          loginCode: data.loginCode,
          fullName: data.fullName,
          role: data.role,
          newPin: data.newPin,
        });
        await loadDirectory();
      }
    } catch {
      setResetError('Network error while resetting PIN.');
    } finally {
      setResettingId(null);
    }
  }

  async function handlePostRoutineNotice(e: React.FormEvent) {
    e.preventDefault();
    if (!noticeTitle.trim() || !noticeBody.trim()) return;
    setPostingNotice(true);
    try {
      const res = await fetch('/api/notices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: noticeTitle,
          body: noticeBody,
          category: 'ROUTINE',
        }),
      });
      if (res.ok) {
        setNoticeTitle('');
        setNoticeBody('');
        await loadDashboard();
      }
    } finally {
      setPostingNotice(false);
    }
  }

  if (loading || !summary) {
    return (
      <AppShell>
        <div className="p-8 text-center text-sm text-slate-500">
          Loading clerk desk...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      schoolName={summary.school.name}
      schoolCode={summary.school.code}
      userName={userInfo?.fullName}
      userRole={userInfo?.role}
      userLoginCode={userInfo?.loginCode}
    >
      <div data-testid="clerk-dashboard" className="space-y-6">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              Admin Clerk Operations Desk
            </h1>
            <p className="text-sm text-slate-500">
              Admissions, staff attendance, Parent/Student login codes, PIN resets, draft marks, and routine notices.
            </p>
          </div>
          <span className="inline-flex w-fit items-center rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
            Student Attendance: Fallback Enabled &bull; Publish / Settings: Owner Only
          </span>
        </div>

        {/* Conditional Today's Shoutouts strip (hidden when 0 praises today) */}
        <TodayPraiseStrip role="ADMIN_CLERK" />

        {/* Teacher Lifecycle, Orphan Alerts, Handovers & Subject Mappings */}
        <ClassAssignmentsPanel />

        {/* Quick Action Tiles (Clerk Scope Only) */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Active Students
            </p>
            <p className="mt-1.5 text-2xl font-extrabold text-slate-900">
              {summary.stats.totalStudents}
            </p>
            <p className="text-xs text-slate-500">
              Across {summary.stats.totalClasses} classes
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Unmarked Today
            </p>
            <p className="mt-1.5 text-2xl font-extrabold text-orange-600">
              {summary.unmarkedClasses.length}
            </p>
            <p className="text-xs text-slate-500">Follow up with teachers</p>
          </div>

          <Link
            href="/students"
            className="flex flex-col justify-between rounded-2xl border border-blue-200/70 bg-blue-50/70 p-4 transition hover:bg-blue-100/70"
          >
            <Users className="h-5 w-5 text-blue-600" />
            <div className="mt-3">
              <p className="text-sm font-bold text-slate-900">
                Admissions &amp; CSV
              </p>
              <p className="text-xs text-slate-600">Import students &amp; codes</p>
            </div>
          </Link>

          <Link
            href="/marks"
            className="flex flex-col justify-between rounded-2xl border border-emerald-200/70 bg-emerald-50/70 p-4 transition hover:bg-emerald-100/70"
          >
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            <div className="mt-3">
              <p className="text-sm font-bold text-slate-900">
                Marks &amp; Draft PDFs
              </p>
              <p className="text-xs text-slate-600">Entry &amp; bulk ZIP</p>
            </div>
          </Link>
        </div>

        {/* Daily Staff Attendance Marking Grid (ADMIN_CLERK) */}
        <StaffAttendanceCard />

        {/* One-Time Reset PIN Slip */}
        {resetSlip && (
          <div
            data-testid="clerk-reset-slip"
            className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-700" />
                <div>
                  <p className="text-sm font-bold text-emerald-900">
                    PIN reset successful for {resetSlip.fullName} ({resetSlip.loginCode})
                  </p>
                  <p className="mt-1 text-xs text-emerald-800">
                    One-time new 6-digit PIN:{' '}
                    <span className="rounded bg-white px-2 py-0.5 font-mono text-base font-black tracking-widest text-slate-900 ring-1 ring-emerald-300">
                      {resetSlip.newPin}
                    </span>{' '}
                    &mdash; Share securely; previous sessions have been revoked.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Slip
              </button>
            </div>
          </div>
        )}

        {resetError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {resetError}
          </div>
        )}

        {/* Parent / Student Login Code Directory */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-orange-600" />
              <h2 className="text-base font-bold text-slate-900">
                Parent &amp; Student Login Code Directory
              </h2>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search code, name, or phone..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  data-testid="clerk-directory-search"
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-orange-500 sm:w-64"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-orange-500"
              >
                <option value="">All Roles</option>
                <option value="PARENT">Parents</option>
                <option value="STUDENT">Students</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-3">Login Code</th>
                  <th className="py-2.5 pr-3">Name &amp; Phone</th>
                  <th className="py-2.5 pr-3">Role</th>
                  <th className="py-2.5 pr-3">Linked Student(s)</th>
                  <th className="py-2.5 pr-3">Last Reset</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {accounts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-6 text-center text-sm text-slate-500"
                    >
                      No parent or student accounts found.
                    </td>
                  </tr>
                ) : (
                  accounts.map((acc) => (
                    <tr key={acc.id} className="hover:bg-slate-50/60">
                      <td className="py-3 pr-3 font-mono text-xs font-extrabold text-orange-700">
                        {acc.loginCode}
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-slate-900">
                          {acc.fullName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {acc.phone || '—'}
                        </p>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            acc.role === 'PARENT'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {acc.role}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-xs text-slate-600">
                        {acc.linkedStudents.length > 0
                          ? acc.linkedStudents
                              .map((s) => `${s.fullName} (${s.classLabel})`)
                              .join(', ')
                          : '—'}
                      </td>
                      <td className="py-3 pr-3 text-xs text-slate-500">
                        {acc.lastPinReset
                          ? `${acc.lastPinReset.byCode} (${new Date(
                              acc.lastPinReset.at
                            ).toLocaleDateString()})`
                          : 'Never'}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          disabled={resettingId === acc.id}
                          onClick={() => handleResetPin(acc)}
                          data-testid="clerk-reset-pin-btn"
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-700 transition hover:bg-orange-100 disabled:opacity-50"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          {resettingId === acc.id ? 'Resetting...' : 'Reset PIN'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bottom Grid: Unmarked Classes & Routine Notices */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section
            data-testid="clerk-unmarked-classes"
            className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs"
          >
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <AlertCircle className="h-4.5 w-4.5" />
              </span>
              <h2 className="text-base font-bold text-slate-900">
                Unmarked Classes Follow-Up
              </h2>
            </div>

            {summary.unmarkedClasses.length === 0 ? (
              <p className="rounded-xl border border-emerald-200/60 bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">
                All classes have completed attendance today.
              </p>
            ) : (
              <div className="space-y-2">
                {summary.unmarkedClasses.map((cls) => (
                  <div
                    key={cls.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {cls.name} - {cls.section}
                      </p>
                      <p className="text-xs text-slate-500">
                        {cls.studentCount} students &bull; Pending teacher entry
                      </p>
                    </div>
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200/70">
                      Unmarked
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Bell className="h-4.5 w-4.5" />
              </span>
              <h2 className="text-base font-bold text-slate-900">
                Routine Notices
              </h2>
            </div>

            <form onSubmit={handlePostRoutineNotice} className="mb-4 space-y-2.5">
              <input
                type="text"
                placeholder="Routine notice title..."
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none focus:border-orange-500"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Write a routine announcement..."
                  value={noticeBody}
                  onChange={(e) => setNoticeBody(e.target.value)}
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-200 px-3.5 text-sm outline-none focus:border-orange-500"
                />
                <button
                  type="submit"
                  disabled={postingNotice}
                  className="inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Post
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {summary.notices.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900">{n.title}</p>
                    {n.category && (
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                        {n.category}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{n.body}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
