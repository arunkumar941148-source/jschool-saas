'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { Student360Drawer } from '@/components/Student360Drawer';
import {
  Bell,
  Plus,
  Search,
  Phone,
  AlertTriangle,
  BarChart3,
  Users,
  FileSpreadsheet,
  SlidersHorizontal,
} from 'lucide-react';

interface AnnualSummary {
  school: {
    id: string;
    name: string;
    code: string;
    academic_year: string;
    enable_fee_alerts: boolean;
    enable_online_fees: boolean;
    enable_ticketing: boolean;
  };
  academicYearRange: { start: string; end: string };
  stats: {
    totalStudents: number;
    totalStaff: number;
    totalClasses: number;
    unmarkedClassesTodayCount: number;
    publishedExamsCount: number;
    draftExamsCount: number;
    studentAttendance: {
      todayPct: number;
      todayPresentCount: number;
      todayMarkedCount: number;
      ytdPct: number;
      ytdTotalRecords: number;
    };
    staffAttendance: {
      todayPct: number;
      todayPresent: number;
      todayAbsent: number;
      todayLeave: number;
      todayMarkedCount: number;
      ytdPct: number;
      ytdTotalRecords: number;
    };
  };
  classWiseSummary: Array<{
    id: string;
    name: string;
    section: string;
    studentCount: number;
    classTeacherName: string | null;
    ytdAttendancePct: number;
    ytdTotalRecords: number;
    markedToday: boolean;
  }>;
  alerts: {
    lowAttendanceStudents: Array<{
      id: string;
      fullName: string;
      admissionNo: string;
      rollNo: number;
      classLabel: string;
      parentName: string;
      parentPhone: string;
      ytdAttendancePct: number;
      absentDays: number;
      leaveDays: number;
      totalDays: number;
    }>;
    highAbsenceTeachers: Array<{
      id: string;
      loginCode: string;
      fullName: string;
      phone: string | null;
      ytdAttendancePct: number;
      absentDays: number;
      leaveDays: number;
      totalDays: number;
    }>;
  };
  notices: Array<{
    id: string;
    title: string;
    body: string;
    category?: string;
    published_at: string;
  }>;
}

interface StaffItem {
  id: string;
  login_code: string;
  full_name: string;
  role: string;
  phone: string | null;
  is_active: boolean;
  assigned_classes: string[];
  attendance: {
    ytdPct: number;
    presentDays: number;
    absentDays: number;
    leaveDays: number;
    totalDays: number;
  };
}

interface StudentSearchHit {
  id: string;
  full_name: string;
  admission_no: string;
  roll_no: number;
  parent_name: string;
  parent_phone: string;
  class: { name: string; section: string };
}

export default function DashboardPage() {
  const router = useRouter();
  const [userInfo, setUserInfo] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [data, setData] = useState<AnnualSummary | null>(null);
  const [staff, setStaff] = useState<StaffItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StudentSearchHit[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [postingNotice, setPostingNotice] = useState(false);
  const [togglingFlag, setTogglingFlag] = useState<string | null>(null);

  async function loadDashboard() {
    try {
      const [meRes, summaryRes, staffRes] = await Promise.all([
        fetch('/api/auth/me'),
        fetch('/api/dashboard/annual-summary'),
        fetch('/api/staff'),
      ]);
      if (
        meRes.status === 401 ||
        summaryRes.status === 401 ||
        staffRes.status === 401
      ) {
        router.push('/login');
        return;
      }
      const me = await meRes.json();
      if (me.user.role !== 'SCHOOL_OWNER' && me.user.role !== 'SUPER_ADMIN') {
        router.push(me.homeRoute || '/login');
        return;
      }
      const summary = await summaryRes.json();
      const staffData = await staffRes.json();
      setUserInfo(me.user);
      setData(summary);
      setStaff(staffData.staff || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) return;
    const timer = setTimeout(() => {
      fetch(`/api/students?search=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : { students: [] }))
        .then((res) => setSearchResults((res.students || []).slice(0, 8)));
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery]);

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
    return (
      <AppShell>
        <div className="p-8 text-center text-sm text-slate-500">
          Loading principal control room...
        </div>
      </AppShell>
    );
  }

  const visibleSearchResults = searchQuery.trim() ? searchResults : [];

  return (
    <AppShell
      schoolName={data.school.name}
      schoolCode={data.school.code}
      userName={userInfo?.fullName}
      userRole={userInfo?.role}
      userLoginCode={userInfo?.loginCode}
    >
      <div className="space-y-6">
        {/* Header & Student 360 Quick Search */}
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
              Principal Control Room &bull; AY {data.school.academic_year}
            </p>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              School Oversight &amp; Annual Attendance
            </h1>
            <p className="text-xs text-slate-500">
              Read-only governance view ({data.academicYearRange.start} to{' '}
              {data.academicYearRange.end}). Daily marking is handled by Teachers &amp; Clerk.
            </p>
          </div>

          <div className="relative w-full lg:w-96">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              data-testid="student-360-search"
              placeholder="Student 360° search (Name, Adm No, or Roll No)..."
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2 pl-10 pr-4 text-sm text-slate-900 shadow-xs outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
            />
            {visibleSearchResults.length > 0 && (
              <div
                data-testid="student-360-results"
                className="absolute left-0 right-0 top-[50px] z-30 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl"
              >
                {visibleSearchResults.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setSelectedStudentId(st.id);
                      setSearchQuery('');
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition hover:bg-orange-50"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {st.full_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {st.class.name}-{st.class.section} &bull; Roll {st.roll_no}{' '}
                        &bull; {st.admission_no}
                      </p>
                    </div>
                    <span className="rounded-md bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-700">
                      360°
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Top KPI Strip (Today + Annual YTD) */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <div
            data-testid="kpi-student-attendance"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Student Attendance
            </p>
            <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900">
              {data.stats.studentAttendance.ytdPct}%{' '}
              <span className="text-xs font-bold text-slate-400">YTD</span>
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              Today:{' '}
              {data.stats.studentAttendance.todayMarkedCount > 0
                ? `${data.stats.studentAttendance.todayPct}%`
                : 'Not marked'}{' '}
              &bull; {data.stats.unmarkedClassesTodayCount} unmarked
            </p>
          </div>

          <div
            data-testid="kpi-teacher-attendance"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Staff Attendance
            </p>
            <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900">
              {data.stats.staffAttendance.ytdPct}%{' '}
              <span className="text-xs font-bold text-slate-400">YTD</span>
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              Today: {data.stats.staffAttendance.todayPresent}P /{' '}
              {data.stats.staffAttendance.todayAbsent}A /{' '}
              {data.stats.staffAttendance.todayLeave}L
            </p>
          </div>

          <Link
            href="/marks"
            data-testid="kpi-exams"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] transition hover:border-orange-300"
          >
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Exams Status
              </p>
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900">
              {data.stats.publishedExamsCount}{' '}
              <span className="text-xs font-bold text-emerald-600">
                Published
              </span>
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              {data.stats.draftExamsCount} Draft &bull; Open to publish
            </p>
          </Link>

          <div
            data-testid="kpi-students"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
          >
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Students &amp; Staff
              </p>
              <Users className="h-4 w-4 text-blue-600" />
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900">
              {data.stats.totalStudents}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              {data.stats.totalClasses} classes &bull; {data.stats.totalStaff}{' '}
              active staff
            </p>
          </div>
        </div>

        {/* Low-Attendance Alerts & Class-Wise Annual Summary */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section
            data-testid="low-attendance-alerts"
            className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
          >
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-50 text-red-600">
                <AlertTriangle className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Low-Attendance Alerts (Read-Only)
                </h2>
                <p className="text-xs text-slate-500">
                  Students below 75% YTD &amp; teachers with high absences
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Students &lt; 75% YTD ({data.alerts.lowAttendanceStudents.length})
                </p>
                {data.alerts.lowAttendanceStudents.length === 0 ? (
                  <p className="rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-700">
                    All students are currently at or above 75% YTD attendance.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.alerts.lowAttendanceStudents.map((st) => (
                      <div
                        key={st.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-100 bg-red-50/50 p-3"
                      >
                        <div>
                          <button
                            type="button"
                            onClick={() => setSelectedStudentId(st.id)}
                            className="text-left text-sm font-bold text-slate-900 hover:text-orange-700 hover:underline"
                          >
                            {st.fullName}
                          </button>
                          <p className="text-xs text-slate-600">
                            {st.classLabel} &bull; {st.parentName}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <a
                            href={`tel:${st.parentPhone}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-xs font-bold text-blue-700 ring-1 ring-slate-200 hover:bg-blue-50"
                          >
                            <Phone className="h-3 w-3" />
                            {st.parentPhone}
                          </a>
                          <span className="rounded-md bg-red-600 px-2 py-0.5 text-xs font-bold text-white">
                            {st.ytdAttendancePct}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Teachers with High Absences (
                  {data.alerts.highAbsenceTeachers.length})
                </p>
                {data.alerts.highAbsenceTeachers.length === 0 ? (
                  <p className="rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-700">
                    No teachers flagged for high absences.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.alerts.highAbsenceTeachers.map((t) => (
                      <div
                        key={t.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/70 bg-amber-50/50 p-3"
                      >
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            {t.fullName}{' '}
                            <span className="font-mono text-xs text-slate-500">
                              ({t.loginCode})
                            </span>
                          </p>
                          <p className="text-xs text-slate-600">
                            {t.absentDays} Absent &bull; {t.leaveDays} Leave
                          </p>
                        </div>
                        <span className="rounded-md bg-amber-500 px-2 py-0.5 text-xs font-bold text-white">
                          {t.ytdAttendancePct}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section
            data-testid="class-ytd-summary"
            className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
          >
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <BarChart3 className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Class-Wise Annual Attendance
                </h2>
                <p className="text-xs text-slate-500">
                  YTD percentage and today&apos;s marking status
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {data.classWiseSummary.map((cls) => (
                <div
                  key={cls.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {cls.name} - {cls.section}
                      </p>
                      <p className="text-xs text-slate-500">
                        {cls.studentCount} students
                        {cls.classTeacherName
                          ? ` • ${cls.classTeacherName}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          cls.markedToday
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {cls.markedToday ? 'Marked Today' : 'Pending Today'}
                      </span>
                      <span className="text-sm font-extrabold text-slate-900">
                        {cls.ytdAttendancePct}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full transition-all ${
                        cls.ytdAttendancePct >= 75
                          ? 'bg-emerald-500'
                          : 'bg-red-500'
                      }`}
                      style={{
                        width: `${Math.max(0, Math.min(100, cls.ytdAttendancePct))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Staff Directory (Read-Only) */}
        <section
          data-testid="staff-directory-panel"
          className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Staff Directory (Read-Only)
              </h2>
              <p className="text-xs text-slate-500">
                Active Teachers &amp; Clerks with YTD attendance percentage
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2.5 pr-3">Name</th>
                  <th className="py-2.5 pr-3">Role</th>
                  <th className="py-2.5 pr-3">Phone</th>
                  <th className="py-2.5 pr-3">Assigned Class</th>
                  <th className="py-2.5 text-right">YTD Attendance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff
                  .filter((s) => s.role !== 'SCHOOL_OWNER' && s.is_active)
                  .map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3">
                        <p className="font-bold text-slate-900">{s.full_name}</p>
                        <p className="font-mono text-xs text-slate-400">
                          {s.login_code}
                        </p>
                      </td>
                      <td className="py-3 pr-3">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                          {s.role.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 pr-3">
                        {s.phone ? (
                          <a
                            href={`tel:${s.phone}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                          >
                            <Phone className="h-3 w-3" />
                            {s.phone}
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-xs text-slate-600">
                        {s.assigned_classes.length > 0
                          ? s.assigned_classes.join(', ')
                          : '—'}
                      </td>
                      <td className="py-3 text-right">
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-extrabold ${
                            s.attendance.totalDays === 0
                              ? 'bg-slate-100 text-slate-500'
                              : s.attendance.ytdPct < 85
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {s.attendance.totalDays > 0
                            ? `${s.attendance.ytdPct}%`
                            : '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bottom Two-Column: Notices & Feature Flags */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Bell className="h-4.5 w-4.5" />
              </span>
              <h2 className="text-base font-bold text-slate-900">
                Executive Notices
              </h2>
            </div>

            <form onSubmit={handlePostNotice} className="mb-4 space-y-2.5">
              <input
                type="text"
                placeholder="Notice title..."
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
                data-testid="notice-title-input"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none focus:border-orange-500"
              />
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  placeholder="Write an executive announcement..."
                  value={noticeBody}
                  onChange={(e) => setNoticeBody(e.target.value)}
                  data-testid="notice-body-input"
                  className="min-h-[42px] flex-1 rounded-xl border border-slate-200 px-3.5 text-sm outline-none focus:border-orange-500"
                />
                <button
                  type="submit"
                  disabled={postingNotice}
                  data-testid="notice-submit-btn"
                  className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Post
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {data.notices.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3"
                >
                  <p className="text-xs font-bold text-slate-900">{n.title}</p>
                  <p className="mt-1 text-xs text-slate-600">{n.body}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <SlidersHorizontal className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  School Feature Flags (Owner Only)
                </h2>
                <p className="text-xs text-slate-500">
                  Controls optional modules such as Parent Fee Status tile
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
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
                  className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-semibold transition ${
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
        </div>
      </div>

      <Student360Drawer
        key={selectedStudentId ?? 'closed'}
        studentId={selectedStudentId}
        onClose={() => setSelectedStudentId(null)}
        onSelectStudent={(id) => setSelectedStudentId(id)}
      />
    </AppShell>
  );
}
