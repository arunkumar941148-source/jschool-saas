'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import {
  Inbox,
  X,
  CheckCircle2,
  Clock,
  ClipboardCheck,
  Send,
  AlertCircle,
  Sparkles,
  Settings,
  FileText,
  MessageSquare,
  CalendarClock,
  Lightbulb,
} from 'lucide-react';

type MainTab =
  | 'APPROVALS'
  | 'ALL'
  | 'COMPLAINT'
  | 'LEAVE'
  | 'SUGGESTION'
  | 'DOCUMENT_REQUEST';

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

interface PendingExamRow {
  id: string;
  name: string;
  academic_year: string;
  is_published: boolean;
  review_note: string | null;
  sent_back_at: string | null;
  created_at: string;
  marksSummary?: {
    classesEntered: number;
    totalClasses: number;
    studentsEntered: number;
    totalStudents: number;
  };
}

function categoryBadge(cat: string): string {
  switch (cat) {
    case 'COMPLAINT':
      return 'bg-rose-50 text-rose-700 ring-rose-200/80';
    case 'LEAVE':
      return 'bg-amber-50 text-amber-800 ring-amber-200/80';
    case 'DOCUMENT_REQUEST':
      return 'bg-sky-50 text-sky-700 ring-sky-200/80';
    case 'SUGGESTION':
      return 'bg-teal-50 text-teal-700 ring-teal-200/80';
    default:
      return 'bg-slate-100 text-slate-700 ring-slate-200/80';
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
  const [ticketingEnabled, setTicketingEnabled] = useState(true);
  const [mainTab, setMainTab] = useState<MainTab>('ALL');
  const [statusTab, setStatusTab] = useState<StatusTab>('OPEN');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [counts, setCounts] = useState({ OPEN: 0, IN_REVIEW: 0, RESOLVED: 0 });
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [pendingExams, setPendingExams] = useState<PendingExamRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Request triage drawer
  const [selected, setSelected] = useState<RequestRow | null>(null);
  const [replyNote, setReplyNote] = useState('');
  const [updating, setUpdating] = useState(false);

  // Exam approval modals
  const [approveTarget, setApproveTarget] = useState<PendingExamRow | null>(
    null
  );
  const [sendBackTarget, setSendBackTarget] = useState<PendingExamRow | null>(
    null
  );
  const [sendBackNote, setSendBackNote] = useState('');
  const [sendBackError, setSendBackError] = useState<string | null>(null);
  const [examBusy, setExamBusy] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{
    tone: 'success' | 'info';
    text: string;
  } | null>(null);

  function showToast(text: string, tone: 'success' | 'info' = 'success') {
    setToast({ text, tone });
    setTimeout(() => setToast(null), 4500);
  }

  async function loadPendingExams() {
    const res = await fetch('/api/exams?includeSummary=true');
    if (res.ok) {
      const data = await res.json();
      const drafts = ((data.exams || []) as PendingExamRow[]).filter(
        (e) => !e.is_published
      );
      setPendingExams(drafts);
    }
  }

  async function loadRequests(
    status = statusTab,
    role = roleFilter,
    tab: MainTab = mainTab
  ) {
    const params = new URLSearchParams({ status });
    if (role !== 'ALL') params.set('role', role);
    if (tab !== 'ALL' && tab !== 'APPROVALS') params.set('category', tab);
    const res = await fetch(`/api/requests?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setTicketingEnabled(Boolean(data.enabled));
      setCounts(data.counts || { OPEN: 0, IN_REVIEW: 0, RESOLVED: 0 });
      setRequests(data.requests || []);
      return Boolean(data.enabled);
    }
    return true;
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
      if (cancelled) return;

      const isTicketingOn = Boolean(me.school?.enable_ticketing);
      const urlTab =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('tab')?.toLowerCase()
          : null;
      const initialTab: MainTab =
        !isTicketingOn || urlTab === 'approvals' ? 'APPROVALS' : 'ALL';

      setSchool(me.school);
      setUser(me.user);
      setTicketingEnabled(isTicketingOn);
      setMainTab(initialTab);

      await Promise.all([
        loadPendingExams(),
        loadRequests('OPEN', 'ALL', initialTab),
      ]);
      if (!cancelled) setLoading(false);
    }
    void init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (approveTarget && !examBusy) setApproveTarget(null);
      else if (sendBackTarget && !examBusy) setSendBackTarget(null);
      else if (selected && !updating) setSelected(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [approveTarget, sendBackTarget, selected, examBusy, updating]);

  function openRow(row: RequestRow) {
    setSelected(row);
    setReplyNote(row.replyNote ?? '');
  }

  async function handleMainTabChange(next: MainTab) {
    setMainTab(next);
    if (next === 'APPROVALS') {
      await loadPendingExams();
    } else {
      await loadRequests(statusTab, roleFilter, next);
    }
  }

  async function handleStatusChange(next: StatusTab) {
    setStatusTab(next);
    await loadRequests(next, roleFilter, mainTab);
  }

  async function handleRoleChange(next: RoleFilter) {
    setRoleFilter(next);
    await loadRequests(statusTab, next, mainTab);
  }

  async function updateRequestStatus(nextStatus: StatusTab) {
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
        await loadRequests(statusTab, roleFilter, mainTab);
        showToast(
          nextStatus === 'RESOLVED'
            ? 'Request marked as resolved.'
            : 'Request moved to In Review.'
        );
      }
    } finally {
      setUpdating(false);
    }
  }

  async function confirmApproveExam() {
    if (!approveTarget) return;
    setExamBusy(true);
    try {
      const res = await fetch('/api/exams', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId: approveTarget.id, isPublished: true }),
      });
      if (res.ok) {
        const name = approveTarget.name;
        setApproveTarget(null);
        await loadPendingExams();
        showToast(`"${name}" approved and published to parents & students.`);
      }
    } finally {
      setExamBusy(false);
    }
  }

  async function confirmSendBackExam(e: React.FormEvent) {
    e.preventDefault();
    if (!sendBackTarget) return;
    const trimmed = sendBackNote.trim();
    if (trimmed.length < 2) {
      setSendBackError('Please enter a short note explaining what to update.');
      return;
    }
    setExamBusy(true);
    setSendBackError(null);
    try {
      const res = await fetch('/api/exams', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: sendBackTarget.id,
          action: 'SEND_BACK',
          reviewNote: trimmed,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setSendBackError(err.error || 'Could not send exam back.');
        return;
      }
      const name = sendBackTarget.name;
      setSendBackTarget(null);
      setSendBackNote('');
      await loadPendingExams();
      showToast(`Feedback sent back to Clerk for "${name}".`, 'info');
    } finally {
      setExamBusy(false);
    }
  }

  const effectiveTab: MainTab = ticketingEnabled ? mainTab : 'APPROVALS';
  const categoryTabs: Array<{
    key: MainTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = ticketingEnabled
    ? [
        {
          key: 'APPROVALS',
          label: 'Approvals',
          icon: ClipboardCheck,
          badge: pendingExams.length > 0 ? pendingExams.length : undefined,
        },
        { key: 'ALL', label: 'All', icon: Inbox },
        { key: 'COMPLAINT', label: 'Complaints', icon: MessageSquare },
        { key: 'LEAVE', label: 'Leave', icon: CalendarClock },
        { key: 'SUGGESTION', label: 'Suggestions', icon: Lightbulb },
        { key: 'DOCUMENT_REQUEST', label: 'Document Requests', icon: FileText },
      ]
    : [
        {
          key: 'APPROVALS',
          label: 'Approvals',
          icon: ClipboardCheck,
          badge: pendingExams.length > 0 ? pendingExams.length : undefined,
        },
      ];

  return (
    <AppShell
      schoolName={school?.name}
      schoolCode={school?.code}
      userName={user?.fullName}
      userRole={user?.role}
      userLoginCode={user?.loginCode}
      enableTicketing={ticketingEnabled}
      pendingApprovalsCount={pendingExams.length}
    >
      {/* Toast Notification */}
      {toast && (
        <div
          data-testid="requests-toast"
          className={`animate-fade-in-up fixed bottom-20 right-4 z-50 flex max-w-sm items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-lg md:bottom-6 ${
            toast.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4.5 w-4.5 shrink-0 text-amber-600" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Sleek Hero Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 rounded-3xl border border-slate-200/80 bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950 p-6 text-white shadow-[0_10px_30px_-15px_rgba(15,23,42,0.45)] sm:flex-row sm:items-center">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-teal-300">
            <Sparkles className="h-3.5 w-3.5" />
            Principal Control Center
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Requests &amp; Approvals
          </h1>
          <p className="mt-1 max-w-xl text-sm text-slate-300">
            {ticketingEnabled
              ? 'Approve unpublished exam results and triage school requests, complaints, leave notes, and document requests in one unified workspace.'
              : 'Review marks completion and approve draft exams for publication.'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-center backdrop-blur-sm">
            <p className="text-xl font-extrabold leading-none text-white">
              {pendingExams.length}
            </p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-teal-200">
              Pending Exams
            </p>
          </div>
          {ticketingEnabled && (
            <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-center backdrop-blur-sm">
              <p className="text-xl font-extrabold leading-none text-white">
                {counts.OPEN}
              </p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-teal-200">
                Open Tickets
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Subtle hint when general ticketing is disabled */}
      {!ticketingEnabled && !loading && (
        <div
          data-testid="ticketing-disabled-hint"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 text-xs text-slate-600 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 shrink-0 text-teal-600" />
            <span>
              General requests &amp; complaints ticketing is currently disabled.
              Exam approvals remain active here.
            </span>
          </div>
          <Link
            href="/settings"
            className="font-bold text-teal-700 transition hover:text-teal-800 hover:underline"
          >
            Enable in Settings &rarr;
          </Link>
        </div>
      )}

      {/* Primary Category / Approvals Tabs */}
      <div
        className="mb-5 flex flex-wrap gap-2"
        data-testid="requests-category-tabs"
      >
        {categoryTabs.map((tab) => {
          const Icon = tab.icon;
          const active = effectiveTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => void handleMainTabChange(tab.key)}
              data-testid={`requests-tab-${tab.key.toLowerCase()}`}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-all duration-150 active:scale-[0.98] ${
                active
                  ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                  : 'border-slate-200/90 bg-white text-slate-600 hover:border-teal-300 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
              {typeof tab.badge === 'number' && tab.badge > 0 && (
                <span
                  className={`ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                    active
                      ? 'bg-teal-400 text-slate-950'
                      : 'bg-teal-100 text-teal-800'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5"
            />
          ))}
        </div>
      ) : effectiveTab === 'APPROVALS' ? (
        <section data-testid="exam-approvals-panel" className="space-y-4">
          {pendingExams.length === 0 ? (
            <div
              data-testid="approvals-empty-state"
              className="rounded-3xl border border-dashed border-slate-200 bg-white p-12 text-center shadow-xs"
            >
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h2 className="text-base font-extrabold text-slate-900">
                All caught up!
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                There are no unpublished draft exams waiting for your approval.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {pendingExams.map((exam) => {
                const summary = exam.marksSummary;
                const classesEntered = summary?.classesEntered ?? 0;
                const totalClasses = summary?.totalClasses ?? 0;
                const studentsEntered = summary?.studentsEntered ?? 0;
                const totalStudents = summary?.totalStudents ?? 0;
                const pct =
                  totalClasses > 0
                    ? Math.round((classesEntered / totalClasses) * 100)
                    : 0;

                return (
                  <article
                    key={exam.id}
                    data-testid={`exam-approval-card-${exam.id}`}
                    className="flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_-8px_rgba(15,23,42,0.08)] transition-all duration-150 hover:border-teal-300"
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-extrabold tracking-tight text-slate-900">
                              {exam.name}
                            </h3>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1 ring-inset ${
                                exam.review_note
                                  ? 'bg-amber-50 text-amber-800 ring-amber-200'
                                  : 'bg-teal-50 text-teal-800 ring-teal-200'
                              }`}
                            >
                              {exam.review_note ? 'Sent Back' : 'Draft'}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs font-medium text-slate-500">
                            Academic Year {exam.academic_year}
                          </p>
                        </div>
                      </div>

                      {/* Marks Completion Summary */}
                      <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50/80 p-3.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-700">
                            Marks Completion
                          </span>
                          <span className="font-extrabold text-teal-700">
                            {pct}%
                          </span>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200/80">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-all duration-300"
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                        <p className="mt-2 text-xs text-slate-600">
                          <span className="font-bold text-slate-900">
                            {classesEntered} / {totalClasses}
                          </span>{' '}
                          classes entered &bull;{' '}
                          <span className="font-bold text-slate-900">
                            {studentsEntered}
                          </span>
                          {totalStudents > 0 ? ` / ${totalStudents}` : ''}{' '}
                          students
                        </p>
                      </div>

                      {exam.review_note && (
                        <div className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                          <p className="font-bold uppercase tracking-wider text-amber-700">
                            Note Sent to Clerk
                          </p>
                          <p className="mt-0.5">{exam.review_note}</p>
                        </div>
                      )}
                    </div>

                    <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                      <button
                        type="button"
                        onClick={() => {
                          setSendBackTarget(exam);
                          setSendBackNote(exam.review_note ?? '');
                          setSendBackError(null);
                        }}
                        data-testid="send-back-exam-btn"
                        className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition-all duration-150 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 active:scale-[0.98]"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Send Back
                      </button>
                      <button
                        type="button"
                        onClick={() => setApproveTarget(exam)}
                        data-testid="approve-publish-exam-btn"
                        className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 text-xs font-bold text-white shadow-sm transition-all duration-150 hover:bg-teal-700 active:scale-[0.98]"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Approve &amp; Publish
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <>
          {/* Status Tabs & Source Role Filter */}
          <div
            className="mb-4 flex flex-wrap items-center justify-between gap-3"
            data-testid="requests-toolbar"
          >
            <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/70 bg-slate-100/90 p-1">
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
                    onClick={() => void handleStatusChange(tab.key)}
                    data-testid={`requests-tab-${tab.key.toLowerCase()}`}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-all duration-150 active:scale-[0.98] ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                        active
                          ? 'bg-teal-100 text-teal-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {counts[tab.key]}
                    </span>
                  </button>
                );
              })}
            </div>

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
                    className={`min-h-[34px] rounded-full border px-3.5 text-xs font-bold transition-all duration-150 active:scale-[0.98] ${
                      active
                        ? 'border-teal-600 bg-teal-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:bg-slate-50'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Requests List */}
          {requests.length === 0 ? (
            <div
              data-testid="requests-empty-state"
              className="rounded-3xl border border-dashed border-slate-200 bg-white p-12 text-center text-sm text-slate-500"
            >
              No {statusTab.replace('_', ' ').toLowerCase()} requests found in
              this view.
            </div>
          ) : (
            <div className="space-y-3">
              {requests.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => openRow(r)}
                  data-testid={`request-row-${r.id}`}
                  className="flex w-full flex-col justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white p-4 text-left shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] transition-all duration-150 hover:border-teal-300 hover:bg-teal-50/20 active:scale-[0.99] sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900">
                        {r.subject}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ring-1 ring-inset ${categoryBadge(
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
                      {r.student
                        ? ` • ${r.student.fullName} (${r.student.classLabel})`
                        : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5 text-xs">
                    <span className="font-mono text-[11px] text-slate-400">
                      {r.createdAt.slice(0, 10)}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        r.status === 'RESOLVED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : r.status === 'IN_REVIEW'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-sky-100 text-sky-700'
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

      {/* Approve & Publish Confirmation Modal */}
      {approveTarget && (
        <div
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
          onClick={() => !examBusy && setApproveTarget(null)}
        >
          <div
            data-testid="approve-exam-modal"
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-in w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
                <CheckCircle2 className="h-5.5 w-5.5" />
              </div>
              <button
                type="button"
                disabled={examBusy}
                onClick={() => setApproveTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close approve modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <h2 className="mt-4 text-lg font-extrabold text-slate-900">
              Approve &amp; Publish Exam?
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Publishing{' '}
              <span className="font-bold text-slate-900">
                {approveTarget.name}
              </span>{' '}
              (AY {approveTarget.academic_year}) will make marks and report card
              PDFs immediately visible to Parents and Students.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={examBusy}
                onClick={() => setApproveTarget(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={examBusy}
                onClick={() => void confirmApproveExam()}
                data-testid="confirm-approve-exam-btn"
                className="min-h-[40px] rounded-xl bg-teal-600 px-5 text-xs font-bold text-white shadow-sm transition hover:bg-teal-700 active:scale-[0.98] disabled:opacity-50"
              >
                {examBusy ? 'Publishing...' : 'Confirm & Publish'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Send Back Modal */}
      {sendBackTarget && (
        <div
          className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
          onClick={() => !examBusy && setSendBackTarget(null)}
        >
          <form
            data-testid="send-back-exam-modal"
            onSubmit={confirmSendBackExam}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-in w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
                  Return for Correction
                </p>
                <h2 className="mt-0.5 text-lg font-extrabold text-slate-900">
                  Send Back {sendBackTarget.name}
                </h2>
              </div>
              <button
                type="button"
                disabled={examBusy}
                onClick={() => setSendBackTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close send back modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Leave a short note for the Admin Clerk explaining what marks or
              details need review before publication.
            </p>
            <textarea
              rows={4}
              value={sendBackNote}
              onChange={(e) => setSendBackNote(e.target.value)}
              data-testid="send-back-note-input"
              placeholder="e.g., Class 7-A Science marks are missing for 3 students."
              className="mt-3 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
            />
            {sendBackError && (
              <p className="mt-2 text-xs font-semibold text-red-600">
                {sendBackError}
              </p>
            )}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={examBusy}
                onClick={() => setSendBackTarget(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={examBusy}
                data-testid="confirm-send-back-exam-btn"
                className="min-h-[40px] rounded-xl bg-amber-500 px-5 text-xs font-bold text-white shadow-sm transition hover:bg-amber-600 active:scale-[0.98] disabled:opacity-50"
              >
                {examBusy ? 'Sending...' : 'Send Back Note'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Right Slide-Over Request Triage Drawer */}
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
                <p className="text-[11px] font-bold uppercase tracking-wider text-teal-600">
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
                  className="w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                />
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void updateRequestStatus('IN_REVIEW')}
                  data-testid="mark-in-review-btn"
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-white transition-all duration-150 hover:bg-amber-600 active:scale-[0.98] disabled:opacity-50"
                >
                  <Clock className="h-4 w-4" />
                  Mark In Review
                </button>
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void updateRequestStatus('RESOLVED')}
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
