'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import {
  CheckSquare,
  Users,
  FileSpreadsheet,
  Bell,
  Wallet,
  AlertCircle,
  Plus,
  ChevronRight,
} from 'lucide-react';

interface DashboardData {
  school: {
    id: string;
    name: string;
    code: string;
    academic_year: string;
    enable_fee_alerts: boolean;
    enable_online_fees: boolean;
    enable_ticketing: boolean;
  };
  stats: {
    totalStudents: number;
    totalClasses: number;
    todayMarkedCount: number;
    todayPresentCount: number;
    todayAttendancePct: number;
    publishedExamsCount: number;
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
    published_at: string;
  }>;
}

function DashboardSkeleton() {
  return (
    <AppShell>
      <div className="animate-pulse">
        {/* KPI Strip Skeleton */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
            >
              <div className="h-3 w-24 rounded bg-slate-200" />
              <div className="mt-2.5 h-7 w-16 rounded-md bg-slate-200" />
              <div className="mt-2 h-3 w-20 rounded bg-slate-100" />
            </div>
          ))}
        </div>

        {/* Quick Actions Skeleton */}
        <div className="mb-3 h-4 w-28 rounded bg-slate-200" />
        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex h-32 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
            >
              <div className="h-9 w-9 rounded-xl bg-slate-200" />
              <div className="space-y-1.5">
                <div className="h-4 w-28 rounded bg-slate-200" />
                <div className="h-3 w-20 rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>

        {/* Bottom Two-Column Skeleton */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="mb-4 h-5 w-44 rounded bg-slate-200" />
            <div className="space-y-2.5">
              <div className="h-14 w-full rounded-xl bg-slate-100" />
              <div className="h-14 w-full rounded-xl bg-slate-100" />
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="mb-4 h-5 w-36 rounded bg-slate-200" />
            <div className="space-y-2.5">
              <div className="h-11 w-full rounded-xl bg-slate-100" />
              <div className="h-11 w-full rounded-xl bg-slate-100" />
              <div className="h-16 w-full rounded-xl bg-slate-100" />
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const [userInfo, setUserInfo] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [postingNotice, setPostingNotice] = useState(false);
  const [togglingFlag, setTogglingFlag] = useState<string | null>(null);

  async function loadDashboard() {
    try {
      const [meRes, dashRes] = await Promise.all([
        fetch('/api/auth/me'),
        fetch('/api/dashboard'),
      ]);
      if (meRes.status === 401 || dashRes.status === 401) {
        router.push('/login');
        return;
      }
      const me = await meRes.json();
      if (me.user.role !== 'SCHOOL_OWNER' && me.user.role !== 'SUPER_ADMIN') {
        router.push(me.homeRoute || '/login');
        return;
      }
      const dash = await dashRes.json();
      setUserInfo(me.user);
      setData(dash);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleToggleFlag(
    key: 'enableFeeAlerts' | 'enableOnlineFees' | 'enableTicketing',
    current: boolean
  ) {
    setTogglingFlag(key);
    try {
      const res = await fetch('/api/school/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: !current }),
      });
      if (res.ok) {
        await loadDashboard();
      }
    } finally {
      setTogglingFlag(null);
    }
  }

  async function handlePostNotice(e: React.FormEvent) {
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
          category: 'EXECUTIVE',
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

  if (loading || !data) {
    return <DashboardSkeleton />;
  }

  return (
    <AppShell
      schoolName={data.school.name}
      schoolCode={data.school.code}
      userName={userInfo?.fullName}
      userRole={userInfo?.role}
      userLoginCode={userInfo?.loginCode}
    >
      {/* Top KPI Strip */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div
          data-testid="kpi-attendance"
          className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Today Attendance
          </p>
          <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900">
            {data.stats.todayMarkedCount > 0
              ? `${data.stats.todayAttendancePct}%`
              : '—'}
          </p>
          <p className="mt-0.5 text-xs font-medium text-slate-500">
            {data.stats.todayPresentCount} / {data.stats.todayMarkedCount} marked
          </p>
        </div>

        <div
          data-testid="kpi-students"
          className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Active Students
          </p>
          <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900">
            {data.stats.totalStudents}
          </p>
          <p className="mt-0.5 text-xs font-medium text-slate-500">
            Across {data.stats.totalClasses} classes
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Published Exams
          </p>
          <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900">
            {data.stats.publishedExamsCount}
          </p>
          <p className="mt-0.5 text-xs font-medium text-slate-500">
            AY {data.school.academic_year}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Unmarked Today
          </p>
          <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-orange-600">
            {data.unmarkedClasses.length}
          </p>
          <p className="mt-0.5 text-xs font-medium text-slate-500">Classes pending</p>
        </div>
      </div>

      {/* LPU Touch-Inspired Quick Action Tile Grid */}
      <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
        Quick Actions
      </h2>
      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Link
          href="/attendance"
          data-testid="tile-attendance"
          className="group flex flex-col justify-between rounded-2xl border border-orange-400/30 bg-gradient-to-br from-orange-500 to-orange-600 p-4 text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 backdrop-blur-xs">
            <CheckSquare className="h-5 w-5" />
          </span>
          <div className="mt-4">
            <p className="text-base font-bold tracking-tight">Mark Attendance</p>
            <p className="text-xs text-orange-100">60s mobile grid</p>
          </div>
        </Link>

        <Link
          href="/students"
          data-testid="tile-students"
          className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] transition hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md active:scale-[0.99]"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Users className="h-5 w-5" />
          </span>
          <div className="mt-4">
            <p className="text-base font-bold tracking-tight text-slate-900">
              Students & CSV
            </p>
            <p className="text-xs text-slate-500">Import & share links</p>
          </div>
        </Link>

        <Link
          href="/marks"
          data-testid="tile-marks"
          className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] transition hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md active:scale-[0.99]"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <FileSpreadsheet className="h-5 w-5" />
          </span>
          <div className="mt-4">
            <p className="text-base font-bold tracking-tight text-slate-900">
              Marks & PDFs
            </p>
            <p className="text-xs text-slate-500">Inline grid & publish</p>
          </div>
        </Link>

        <div
          data-testid="tile-fees"
          className="flex flex-col justify-between rounded-2xl border border-dashed border-slate-300 bg-slate-100/70 p-4 text-slate-500"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-200/70 text-slate-400">
            <Wallet className="h-5 w-5" />
          </span>
          <div className="mt-4">
            <p className="text-base font-bold tracking-tight text-slate-700">
              Fee Module
            </p>
            <p className="text-xs text-slate-500">
              {data.school.enable_online_fees
                ? 'Enabled'
                : 'Active when Fee Module enabled'}
            </p>
          </div>
        </div>
      </div>

      {/* Two-Column Bottom Section: Unmarked Classes & Notices */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Unmarked Classes */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <AlertCircle className="h-4.5 w-4.5" />
              </span>
              <h3 className="text-base font-bold text-slate-900">
                Classes Not Marked Today
              </h3>
            </div>
            <Link
              href="/attendance"
              className="inline-flex min-h-[36px] items-center rounded-lg px-2 text-xs font-bold text-orange-600 hover:bg-orange-50"
            >
              Mark Now
            </Link>
          </div>

          {data.unmarkedClasses.length === 0 ? (
            <p className="rounded-xl border border-emerald-200/60 bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">
              All classes have completed attendance for today!
            </p>
          ) : (
            <div className="space-y-2">
              {data.unmarkedClasses.map((cls) => (
                <Link
                  key={cls.id}
                  href={`/attendance?classId=${cls.id}`}
                  className="flex min-h-[56px] items-center justify-between rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3 transition hover:border-orange-200 hover:bg-orange-50/50"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {cls.name} - {cls.section}
                    </p>
                    <p className="text-xs font-medium text-slate-500">
                      {cls.studentCount} students
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Notices */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
          <div className="mb-4 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Bell className="h-4.5 w-4.5" />
            </span>
            <h3 className="text-base font-bold text-slate-900">
              School Notices
            </h3>
          </div>

          <form onSubmit={handlePostNotice} className="mb-4 space-y-2.5">
            <input
              type="text"
              placeholder="Notice title..."
              value={noticeTitle}
              onChange={(e) => setNoticeTitle(e.target.value)}
              data-testid="notice-title-input"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
            />
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                placeholder="Write a quick announcement for parents..."
                value={noticeBody}
                onChange={(e) => setNoticeBody(e.target.value)}
                data-testid="notice-body-input"
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
              />
              <button
                type="submit"
                disabled={postingNotice}
                data-testid="notice-submit-btn"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.98] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                Post
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            {data.notices.map((n) => (
              <div
                key={n.id}
                className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5"
              >
                <p className="text-sm font-bold text-slate-900">{n.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {n.body}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* School Owner Settings & Feature Flags */}
      <section className="mt-6 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
        <div className="mb-3">
          <h3 className="text-base font-bold text-slate-900">
            School Feature Flags (Owner Only)
          </h3>
          <p className="text-xs text-slate-500">
            Controls add-on visibility such as the Parent Fee Status tile.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {(
            [
              {
                key: 'enableFeeAlerts' as const,
                label: 'Fee Alerts',
                enabled: data.school.enable_fee_alerts,
              },
              {
                key: 'enableOnlineFees' as const,
                label: 'Online Fees',
                enabled: data.school.enable_online_fees,
              },
              {
                key: 'enableTicketing' as const,
                label: 'Ticketing Module',
                enabled: data.school.enable_ticketing,
              },
            ] as const
          ).map((flag) => (
            <button
              key={flag.key}
              type="button"
              disabled={togglingFlag === flag.key}
              onClick={() => handleToggleFlag(flag.key, flag.enabled)}
              data-testid={`flag-toggle-${flag.key}`}
              className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-semibold transition ${
                flag.enabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              <span>{flag.label}</span>
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                  flag.enabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {flag.enabled ? 'ON' : 'OFF'}
              </span>
            </button>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
