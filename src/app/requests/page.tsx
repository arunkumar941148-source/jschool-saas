'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { Inbox, X, CheckCircle2, Clock } from 'lucide-react';

type StatusTab = 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
type RoleFilter = 'ALL' | 'PARENT' | 'TEACHER' | 'STUDENT';

interface RequestRow {
  id: string;
  category: string;
  subject: string;
  description: string;
  status: StatusTab;
  replyNote: string | null;
  raisedByRole: string;
  raisedBy: { id: string; full_name: string; login_code: string; role: string };
  student: {
    id: string;
    fullName: string;
    admissionNo: string;
    classLabel: string;
  } | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

function categoryBadge(cat: string): string {
  switch (cat) {
    case 'COMPLAINT':
      return 'bg-red-50 text-red-700 ring-red-200';
    case 'LEAVE':
      return 'bg-amber-50 text-amber-800 ring-amber-200';
    case 'DOCUMENT_REQUEST':
      return 'bg-blue-50 text-blue-700 ring-blue-200';
    case 'SUGGESTION':
      return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
    default:
      return 'bg-slate-100 text-slate-700 ring-slate-200';
  }
}

export default function RequestsPage() {
  const router = useRouter();
  const [school, setSchool] = useState<{
    name: string;
    code: string;
    enable_ticketing: boolean;
  } | null>(null);
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [counts, setCounts] = useState({ OPEN: 0, IN_REVIEW: 0, RESOLVED: 0 });
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [statusTab, setStatusTab] = useState<StatusTab>('OPEN');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<RequestRow | null>(null);
  const [replyNote, setReplyNote] = useState('');
  const [updating, setUpdating] = useState(false);

  async function loadRequests(tab = statusTab, role = roleFilter) {
    const params = new URLSearchParams({ status: tab });
    if (role !== 'ALL') params.set('role', role);
    const res = await fetch(`/api/requests?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setEnabled(Boolean(data.enabled));
      setCounts(data.counts || { OPEN: 0, IN_REVIEW: 0, RESOLVED: 0 });
      setRequests(data.requests || []);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      const meRes = await fetch('/api/auth/me');
      if (meRes.status === 401) {
        router.push('/login');
        return;
      }
      const me = await meRes.json();
      if (me.user.role !== 'SCHOOL_OWNER' && me.user.role !== 'SUPER_ADMIN') {
        router.push(me.homeRoute || '/login');
        return;
      }
      if (!cancelled) {
        setSchool(me.school);
        setUser(me.user);
        setEnabled(Boolean(me.school?.enable_ticketing));
        await loadRequests('OPEN', 'ALL');
        setLoading(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selected) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !updating) setSelected(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, updating]);

  function openRow(row: RequestRow) {
    setSelected(row);
    setReplyNote(row.replyNote ?? '');
  }

  async function handleTabChange(next: StatusTab) {
    setStatusTab(next);
    await loadRequests(next, roleFilter);
  }

  async function handleRoleChange(next: RoleFilter) {
    setRoleFilter(next);
    await loadRequests(statusTab, next);
  }

  async function updateStatus(nextStatus: StatusTab) {
    if (!selected) return;
    setUpdating(true);
    try {
      const res = await fetch(`/api/requests/${selected.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          replyNote: replyNote.trim() || null,
        }),
      });
      if (res.ok) {
        setSelected(null);
        await loadRequests(statusTab, roleFilter);
      }
    } finally {
      setUpdating(false);
    }
  }

  return (
    <AppShell
      schoolName={school?.name}
      schoolCode={school?.code}
      userName={user?.fullName}
      userRole={user?.role}
      userLoginCode={user?.loginCode}
      enableTicketing={enabled}
    >
      <div className="mb-5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
          Principal Triage Queue
        </p>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
          Requests &amp; Complaints Inbox
        </h1>
        <p className="text-xs text-slate-500">
          Review, reply to, and resolve leave requests, complaints, suggestions, and document requests.
        </p>
      </div>

      {!enabled && !loading ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Inbox className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <p className="text-sm font-bold text-slate-700">
            Requests / Ticketing module is currently disabled.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Enable &ldquo;Ticketing Module&rdquo; in Settings to open the inbox.
          </p>
        </div>
      ) : (
        <>
          {/* Status Tabs */}
          <div
            className="mb-4 flex flex-wrap items-center justify-between gap-3"
            data-testid="requests-toolbar"
          >
            <div className="flex flex-wrap gap-1.5 rounded-2xl bg-slate-100 p-1">
              {(
                [
                  { key: 'OPEN' as const, label: 'Open' },
                  { key: 'IN_REVIEW' as const, label: 'In Review' },
                  { key: 'RESOLVED' as const, label: 'Resolved' },
                ] as const
              ).map((tab) => {
                const active = statusTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => void handleTabChange(tab.key)}
                    data-testid={`requests-tab-${tab.key.toLowerCase()}`}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-all duration-150 active:scale-[0.98] ${
                      active
                        ? 'bg-white text-orange-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                        active
                          ? 'bg-orange-100 text-orange-700'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {counts[tab.key]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Source Role Filter Chips */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { key: 'ALL' as const, label: 'All' },
                  { key: 'PARENT' as const, label: 'Parent' },
                  { key: 'TEACHER' as const, label: 'Teacher' },
                  { key: 'STUDENT' as const, label: 'Student' },
                ] as const
              ).map((chip) => {
                const active = roleFilter === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => void handleRoleChange(chip.key)}
                    data-testid={`requests-role-${chip.key.toLowerCase()}`}
                    className={`min-h-[34px] rounded-full border px-3 text-xs font-bold transition-all duration-150 active:scale-[0.98] ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Requests List */}
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"
                />
              ))}
            </div>
          ) : requests.length === 0 ? (
            <div
              data-testid="requests-empty-state"
              className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-400"
            >
              No {statusTab.replace('_', ' ').toLowerCase()} requests found.
            </div>
          ) : (
            <div className="space-y-2.5">
              {requests.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => openRow(r)}
                  data-testid={`request-row-${r.id}`}
                  className="flex w-full flex-col justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition-all duration-150 hover:border-orange-300 hover:bg-orange-50/30 active:scale-[0.99] sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900">
                        {r.subject}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ring-1 ring-inset ${categoryBadge(
                          r.category
                        )}`}
                      >
                        {r.category.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">
                        {r.raisedBy.full_name}
                      </span>{' '}
                      ({r.raisedByRole.replace('_', ' ')})
                      {r.student ? ` • ${r.student.fullName} (${r.student.classLabel})` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs">
                    <span className="font-mono text-[11px] text-slate-400">
                      {r.createdAt.slice(0, 10)}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        r.status === 'RESOLVED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : r.status === 'IN_REVIEW'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {r.status.replace('_', ' ')}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* Right Slide-Over Triage Drawer */}
      {selected && (
        <div
          className="animate-backdrop-in fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => !updating && setSelected(null)}
        >
          <div
            data-testid="request-detail-drawer"
            onClick={(e) => e.stopPropagation()}
            className="animate-drawer-in flex h-full w-full max-w-md flex-col overflow-y-auto bg-white shadow-2xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                  Request Detail
                </p>
                <h2 className="text-base font-extrabold text-slate-900">
                  {selected.subject}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50"
                aria-label="Close request drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 p-5">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-xs">
                <p className="font-bold text-slate-900">
                  {selected.raisedBy.full_name} ({selected.raisedBy.login_code})
                </p>
                <p className="text-slate-500">
                  Role: {selected.raisedByRole.replace('_', ' ')}
                  {selected.student
                    ? ` • Student: ${selected.student.fullName} (${selected.student.classLabel})`
                    : ''}
                </p>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                  {selected.description}
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Reply / Resolution Note
                </label>
                <textarea
                  rows={4}
                  value={replyNote}
                  onChange={(e) => setReplyNote(e.target.value)}
                  data-testid="request-reply-input"
                  placeholder="Write a reply visible to the sender..."
                  className="w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                />
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void updateStatus('IN_REVIEW')}
                  data-testid="mark-in-review-btn"
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-white transition-all duration-150 hover:bg-amber-600 active:scale-[0.98] disabled:opacity-50"
                >
                  <Clock className="h-4 w-4" />
                  Mark In Review
                </button>
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void updateStatus('RESOLVED')}
                  data-testid="resolve-request-btn"
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white transition-all duration-150 hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Mark Resolved
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
