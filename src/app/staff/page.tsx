'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { QuickPraiseModal } from '@/components/QuickPraiseModal';
import {
  PRAISE_VISIBILITY_OPTIONS,
  type PraiseVisibilityValue,
} from '@/lib/praiseMeta';
import {
  UserCheck,
  Phone,
  X,
  CalendarCheck,
  Sparkles,
  ShieldAlert,
  RotateCcw,
  Search,
} from 'lucide-react';

interface StaffSummary {
  id: string;
  login_code: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: string;
  is_active: boolean;
  is_permanently_dismissed: boolean;
  suspended_from: string | null;
  suspended_to: string | null;
  suspension_reason: string | null;
  discipline_status: 'ACTIVE' | 'SUSPENDED' | 'DISMISSED' | 'INACTIVE';
  today_status: string | null;
  assigned_classes: string[];
  attendance: {
    ytdPct: number;
    presentDays: number;
    absentDays: number;
    leaveDays: number;
    totalDays: number;
  };
}

interface StaffDetail {
  id: string;
  loginCode: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: string;
  isActive: boolean;
  assignedClasses: string[];
  discipline: {
    status: 'ACTIVE' | 'SUSPENDED' | 'DISMISSED' | 'INACTIVE';
    isPermanentlyDismissed: boolean;
    suspendedFrom: string | null;
    suspendedTo: string | null;
    reason: string | null;
  };
  todayStatus: string | null;
  attendanceYtd: {
    academicYear: string;
    percentage: number;
    presentDays: number;
    absentDays: number;
    leaveDays: number;
    totalDays: number;
  };
  praises: Array<{
    id: string;
    visibility: PraiseVisibilityValue;
    title: string;
    message: string;
    revokedAt: string | null;
    clapCount: number;
    createdAt: string;
    givenByName: string;
  }>;
}

type StaffFilterPill = 'ALL' | 'TEACHER' | 'OTHER' | 'DISCIPLINED';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function statusBadgeClass(status: string): string {
  if (status === 'DISMISSED') return 'bg-red-100 text-red-700 ring-red-200';
  if (status === 'SUSPENDED') return 'bg-amber-100 text-amber-800 ring-amber-200';
  if (status === 'INACTIVE') return 'bg-slate-200 text-slate-600 ring-slate-300';
  return 'bg-emerald-100 text-emerald-700 ring-emerald-200';
}

export default function StaffDirectoryPage() {
  const router = useRouter();
  const [school, setSchool] = useState<{
    name: string;
    code: string;
    enable_ticketing?: boolean;
  } | null>(null);
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [staff, setStaff] = useState<StaffSummary[]>([]);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<StaffFilterPill>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<StaffDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Quick Praise Modal state
  const [praiseModalOpen, setPraiseModalOpen] = useState(false);
  const [praiseFeedback, setPraiseFeedback] = useState<string | null>(null);

  // Discipline form
  const [discMode, setDiscMode] = useState<'SUSPEND' | 'DISMISS'>('SUSPEND');
  const [discFrom, setDiscFrom] = useState('');
  const [discTo, setDiscTo] = useState('');
  const [discReason, setDiscReason] = useState('');
  const [discSubmitting, setDiscSubmitting] = useState(false);
  const [discFeedback, setDiscFeedback] = useState<string | null>(null);
  const [discError, setDiscError] = useState<string | null>(null);

  async function loadList() {
    const [meRes, staffRes] = await Promise.all([
      fetch('/api/auth/me'),
      fetch('/api/staff'),
    ]);
    if (meRes.status === 401 || staffRes.status === 401) {
      router.push('/login');
      return;
    }
    const me = await meRes.json();
    if (me.user.role !== 'SCHOOL_OWNER' && me.user.role !== 'SUPER_ADMIN') {
      router.push(me.homeRoute || '/login');
      return;
    }
    const data = await staffRes.json();
    setSchool(me.school);
    setUser(me.user);
    setPendingApprovalsCount(Number(me.pendingApprovalsCount ?? 0));
    setStaff(data.staff || []);
    setLoading(false);
  }

  async function loadDetail(id: string) {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/staff/${id}`);
      if (res.ok) {
        const data = await res.json();
        setDetail(data.staff);
      }
    } finally {
      setDetailLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      await Promise.resolve();
      if (!cancelled) {
        await loadList();
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openStaff(id: string) {
    setSelectedId(id);
    setDetail(null);
    setPraiseFeedback(null);
    setDiscFeedback(null);
    setDiscError(null);
    setDiscReason('');
    setDiscMode('SUSPEND');
    setDiscFrom(todayIso());
    setDiscTo(todayIso());
    void loadDetail(id);
  }

  async function handleDisciplineSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setDiscSubmitting(true);
    setDiscFeedback(null);
    setDiscError(null);
    try {
      const res = await fetch(`/api/staff/${detail.id}/discipline`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: discMode,
          from: discMode === 'SUSPEND' ? discFrom : undefined,
          to: discMode === 'SUSPEND' ? discTo : undefined,
          reason: discReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDiscError(data.error || 'Action failed');
        return;
      }
      setDiscReason('');
      setDiscFeedback(
        discMode === 'DISMISS'
          ? 'Staff member permanently dismissed and logged out.'
          : 'Staff member suspended for the selected date range.'
      );
      await Promise.all([loadDetail(detail.id), loadList()]);
    } finally {
      setDiscSubmitting(false);
    }
  }

  async function handleReinstate() {
    if (!detail) return;
    setDiscSubmitting(true);
    setDiscFeedback(null);
    setDiscError(null);
    try {
      const res = await fetch(`/api/staff/${detail.id}/discipline`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'REINSTATE' }),
      });
      if (res.ok) {
        setDiscFeedback('Staff member reinstated to Active status.');
        await Promise.all([loadDetail(detail.id), loadList()]);
      }
    } finally {
      setDiscSubmitting(false);
    }
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const nonOwnerStaff = staff.filter((s) => s.role !== 'SCHOOL_OWNER');
  const visibleStaff = nonOwnerStaff.filter((s) => {
    if (activeFilter === 'TEACHER' && s.role !== 'TEACHER') return false;
    if (activeFilter === 'OTHER' && s.role === 'TEACHER') return false;
    if (
      activeFilter === 'DISCIPLINED' &&
      s.discipline_status !== 'SUSPENDED' &&
      s.discipline_status !== 'DISMISSED'
    ) {
      return false;
    }
    if (normalizedQuery) {
      const classesText = s.assigned_classes.join(' ').toLowerCase();
      return (
        s.full_name.toLowerCase().includes(normalizedQuery) ||
        s.login_code.toLowerCase().includes(normalizedQuery) ||
        (s.phone ?? '').toLowerCase().includes(normalizedQuery) ||
        classesText.includes(normalizedQuery)
      );
    }
    return true;
  });

  const filterPills: Array<{ key: StaffFilterPill; label: string }> = [
    { key: 'ALL', label: 'All' },
    { key: 'TEACHER', label: 'Teachers' },
    { key: 'OTHER', label: 'Other Staff' },
    { key: 'DISCIPLINED', label: 'Suspended/Dismissed' },
  ];

  return (
    <AppShell
      schoolName={school?.name}
      schoolCode={school?.code}
      userName={user?.fullName}
      userRole={user?.role}
      userLoginCode={user?.loginCode}
      enableTicketing={school?.enable_ticketing}
      pendingApprovalsCount={pendingApprovalsCount}
    >
      <div className="mb-5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
          Principal Governance
        </p>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
          Staff Directory &amp; Actions
        </h1>
        <p className="text-xs text-slate-500">
          Click any staff member to inspect Today &amp; YTD attendance, send praise, or manage suspension and dismissal.
        </p>
      </div>

      {/* Instant Search + Filter Pills */}
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            data-testid="staff-search-input"
            placeholder="Search name, ID, phone, or class..."
            className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 shadow-xs outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
          />
        </div>

        <div className="flex flex-wrap gap-1.5" data-testid="staff-filter-pills">
          {filterPills.map((pill) => {
            const active = activeFilter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => setActiveFilter(pill.key)}
                data-testid={`staff-filter-${pill.key.toLowerCase()}`}
                className={`min-h-[36px] rounded-full border px-3.5 py-1 text-xs font-bold transition ${
                  active
                    ? 'border-orange-500 bg-orange-600 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-sm text-slate-500">
          Loading staff directory...
        </div>
      ) : (
        <section
          data-testid="staff-directory-panel"
          className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">Staff Member</th>
                  <th className="px-4 py-3.5">Role</th>
                  <th className="px-4 py-3.5">Phone</th>
                  <th className="px-4 py-3.5">Assigned Class</th>
                  <th className="px-4 py-3.5">Today</th>
                  <th className="px-4 py-3.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleStaff.map((s) => (
                  <tr
                    key={s.id}
                    data-testid={`staff-row-${s.login_code}`}
                    onClick={() => openStaff(s.id)}
                    className="cursor-pointer transition hover:bg-orange-50/50"
                  >
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openStaff(s.id);
                        }}
                        className="text-left"
                      >
                        <p className="font-bold text-slate-900 hover:text-orange-700">
                          {s.full_name}
                        </p>
                        <p className="font-mono text-xs text-slate-400">
                          {s.login_code}
                        </p>
                      </button>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        {s.role.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      {s.phone ? (
                        <a
                          href={`tel:${s.phone}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                        >
                          <Phone className="h-3 w-3" />
                          {s.phone}
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {s.assigned_classes.length > 0
                        ? s.assigned_classes.join(', ')
                        : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          s.today_status === 'PRESENT'
                            ? 'bg-emerald-100 text-emerald-700'
                            : s.today_status === 'ABSENT'
                            ? 'bg-red-100 text-red-700'
                            : s.today_status === 'LEAVE'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {s.today_status ?? 'UNMARKED'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <span
                        data-testid={`staff-status-${s.login_code}`}
                        className={`inline-flex rounded-md px-2.5 py-0.5 text-[11px] font-bold ring-1 ring-inset ${statusBadgeClass(
                          s.discipline_status
                        )}`}
                      >
                        {s.discipline_status}
                      </span>
                    </td>
                  </tr>
                ))}
                {visibleStaff.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      data-testid="staff-empty-state"
                      className="px-4 py-10 text-center text-sm text-slate-400"
                    >
                      {searchQuery.trim()
                        ? `No staff members found for '${searchQuery.trim()}'.`
                        : 'No staff members match this filter.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Detail Drawer */}
      {selectedId && (
        <div
          className="animate-backdrop-in fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => setSelectedId(null)}
        >
          <div
            data-testid="staff-detail-drawer"
            onClick={(e) => e.stopPropagation()}
            className="animate-drawer-in flex h-full w-full max-w-md flex-col overflow-y-auto bg-white shadow-2xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                  Staff Detail View
                </p>
                <h2 className="text-base font-extrabold text-slate-900">
                  {detail?.fullName ?? 'Loading...'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                data-testid="staff-drawer-close"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50"
                aria-label="Close staff detail"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 p-5">
              {detailLoading || !detail ? (
                <p className="text-sm text-slate-500">Loading staff details...</p>
              ) : (
                <>
                  {/* Basic & Status */}
                  <section className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                        <UserCheck className="h-3.5 w-3.5 text-orange-600" />
                        Profile
                      </span>
                      <span
                        data-testid="staff-drawer-status"
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset ${statusBadgeClass(
                          detail.discipline.status
                        )}`}
                      >
                        {detail.discipline.status}
                      </span>
                    </div>
                    <dl className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <dt className="text-slate-400">Login Code</dt>
                        <dd className="font-mono font-bold text-slate-900">
                          {detail.loginCode}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Role</dt>
                        <dd className="font-bold text-slate-900">
                          {detail.role.replace('_', ' ')}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Phone</dt>
                        <dd>
                          {detail.phone ? (
                            <a
                              href={`tel:${detail.phone}`}
                              className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline"
                            >
                              <Phone className="h-3 w-3" />
                              {detail.phone}
                            </a>
                          ) : (
                            '—'
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-400">Assigned Class</dt>
                        <dd className="font-semibold text-slate-800">
                          {detail.assignedClasses.length > 0
                            ? detail.assignedClasses.join(', ')
                            : '—'}
                        </dd>
                      </div>
                    </dl>
                    {detail.discipline.reason && (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                        <p className="font-bold">Disciplinary Note:</p>
                        <p>{detail.discipline.reason}</p>
                        {detail.discipline.suspendedFrom &&
                          detail.discipline.suspendedTo && (
                            <p className="mt-0.5 font-mono text-[11px]">
                              {detail.discipline.suspendedFrom.slice(0, 10)} →{' '}
                              {detail.discipline.suspendedTo.slice(0, 10)}
                            </p>
                          )}
                      </div>
                    )}
                  </section>

                  {/* Today & YTD Attendance */}
                  <section
                    data-testid="staff-drawer-attendance"
                    className="rounded-2xl border border-slate-200/80 bg-white p-4"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                        <CalendarCheck className="h-3.5 w-3.5 text-emerald-600" />
                        Attendance ({detail.attendanceYtd.academicYear})
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        Today: {detail.todayStatus ?? 'Unmarked'}
                      </span>
                    </div>
                    <p className="mb-2 text-lg font-black text-slate-900">
                      {detail.attendanceYtd.percentage}%{' '}
                      <span className="text-xs font-bold text-slate-400">
                        YTD ({detail.attendanceYtd.totalDays} days)
                      </span>
                    </p>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="rounded-xl bg-emerald-50 p-2">
                        <p className="text-base font-black text-emerald-700">
                          {detail.attendanceYtd.presentDays}
                        </p>
                        <p className="text-emerald-800/80">Present</p>
                      </div>
                      <div className="rounded-xl bg-red-50 p-2">
                        <p className="text-base font-black text-red-700">
                          {detail.attendanceYtd.absentDays}
                        </p>
                        <p className="text-red-800/80">Absent</p>
                      </div>
                      <div className="rounded-xl bg-amber-50 p-2">
                        <p className="text-base font-black text-amber-700">
                          {detail.attendanceYtd.leaveDays}
                        </p>
                        <p className="text-amber-800/80">Leave</p>
                      </div>
                    </div>
                  </section>

                  {/* Give Praise */}
                  <section className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
                        <Sparkles className="h-3.5 w-3.5" />
                        Praise &amp; Appreciation ({detail.praises.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPraiseFeedback(null);
                          setPraiseModalOpen(true);
                        }}
                        data-testid="staff-open-praise-btn"
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Give Praise
                      </button>
                    </div>
                    {praiseFeedback && (
                      <p
                        data-testid="staff-praise-success"
                        className="mb-2 rounded-lg bg-emerald-100 px-2.5 py-1.5 text-xs font-semibold text-emerald-800"
                      >
                        {praiseFeedback}
                      </p>
                    )}

                    {detail.praises.length > 0 ? (
                      <div className="mt-2 space-y-2">
                        {detail.praises.map((p) => {
                          const visMeta =
                            PRAISE_VISIBILITY_OPTIONS[p.visibility];
                          const isRevoked = Boolean(p.revokedAt);
                          return (
                            <div
                              key={p.id}
                              data-testid={`staff-praise-item-${p.id}`}
                              className={`rounded-xl p-2.5 text-xs ring-1 ${
                                isRevoked
                                  ? 'bg-slate-50 opacity-75 ring-slate-200'
                                  : 'bg-white ring-emerald-200/60'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <p className="font-bold text-slate-900">
                                  {p.title}
                                </p>
                                <div className="flex items-center gap-1">
                                  {visMeta && (
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ring-1 ring-inset ${visMeta.badgeClass}`}
                                    >
                                      {visMeta.label}
                                    </span>
                                  )}
                                  {isRevoked && (
                                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[9px] font-bold uppercase text-rose-700">
                                      Revoked
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="mt-0.5 text-slate-600">{p.message}</p>
                              <div className="mt-1.5 flex items-center justify-between text-[10px]">
                                <span className="text-slate-400">
                                  {p.clapCount} acknowledged
                                </span>
                                <button
                                  type="button"
                                  data-testid={`staff-praise-toggle-revoke-${p.id}`}
                                  onClick={async () => {
                                    const res = await fetch(`/api/praises/${p.id}`, {
                                      method: 'PATCH',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ revoked: !isRevoked }),
                                    });
                                    if (res.ok && selectedId) {
                                      const dRes = await fetch(`/api/staff/${selectedId}`);
                                      if (dRes.ok) {
                                        setDetail((await dRes.json()).staff);
                                      }
                                    }
                                  }}
                                  className={`font-bold hover:underline ${
                                    isRevoked ? 'text-emerald-700' : 'text-rose-600'
                                  }`}
                                >
                                  {isRevoked ? 'Restore' : 'Revoke'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        No praises recorded yet.
                      </p>
                    )}
                  </section>

                  {/* Suspend / Dismiss / Reinstate */}
                  <section className="rounded-2xl border border-red-200/80 bg-red-50/30 p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-red-700">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Disciplinary Action
                      </span>
                      {detail.discipline.status !== 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={handleReinstate}
                          disabled={discSubmitting}
                          data-testid="staff-reinstate-btn"
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reinstate
                        </button>
                      )}
                    </div>

                    <form onSubmit={handleDisciplineSubmit} className="space-y-2.5">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setDiscMode('SUSPEND')}
                          data-testid="staff-disc-mode-suspend"
                          className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                            discMode === 'SUSPEND'
                              ? 'border-amber-400 bg-amber-100 text-amber-900'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          Date Suspension
                        </button>
                        <button
                          type="button"
                          onClick={() => setDiscMode('DISMISS')}
                          data-testid="staff-disc-mode-dismiss"
                          className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                            discMode === 'DISMISS'
                              ? 'border-red-400 bg-red-100 text-red-900'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          Permanent Dismiss
                        </button>
                      </div>

                      {discMode === 'SUSPEND' && (
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-[11px] font-semibold text-slate-600">
                            From
                            <input
                              type="date"
                              value={discFrom}
                              onChange={(e) => setDiscFrom(e.target.value)}
                              data-testid="staff-disc-from"
                              className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs"
                            />
                          </label>
                          <label className="text-[11px] font-semibold text-slate-600">
                            To
                            <input
                              type="date"
                              value={discTo}
                              onChange={(e) => setDiscTo(e.target.value)}
                              data-testid="staff-disc-to"
                              className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs"
                            />
                          </label>
                        </div>
                      )}

                      <input
                        type="text"
                        placeholder="Reason for disciplinary action..."
                        value={discReason}
                        onChange={(e) => setDiscReason(e.target.value)}
                        data-testid="staff-disc-reason"
                        className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-red-500"
                      />

                      {discError && (
                        <p className="text-xs font-semibold text-red-700">
                          {discError}
                        </p>
                      )}
                      {discFeedback && (
                        <p
                          data-testid="staff-disc-success"
                          className="text-xs font-semibold text-emerald-700"
                        >
                          {discFeedback}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={discSubmitting}
                        data-testid="staff-disc-submit"
                        className={`inline-flex min-h-[38px] items-center justify-center rounded-xl px-4 text-xs font-bold text-white disabled:opacity-50 ${
                          discMode === 'DISMISS'
                            ? 'bg-red-600 hover:bg-red-700'
                            : 'bg-amber-600 hover:bg-amber-700'
                        }`}
                      >
                        {discSubmitting
                          ? 'Applying...'
                          : discMode === 'DISMISS'
                          ? 'Confirm Permanent Dismissal'
                          : 'Apply Date Suspension'}
                      </button>
                    </form>
                  </section>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {praiseModalOpen && detail && (
        <QuickPraiseModal
          open={praiseModalOpen}
          initialRecipient={{
            type: 'TEACHER',
            id: detail.id,
            name: detail.fullName,
            subtitle: [
              detail.assignedClasses.length > 0
                ? detail.assignedClasses.join(', ')
                : null,
              detail.loginCode,
            ]
              .filter(Boolean)
              .join(' · '),
          }}
          onClose={() => setPraiseModalOpen(false)}
          onSent={(name) => {
            setPraiseFeedback(
              `Praise sent to ${name}! They'll see it on their dashboard.`
            );
            void loadDetail(detail.id);
          }}
        />
      )}
    </AppShell>
  );
}
