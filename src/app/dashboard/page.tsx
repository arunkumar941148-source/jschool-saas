'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { Student360Drawer } from '@/components/Student360Drawer';
import { QuickPraiseModal } from '@/components/QuickPraiseModal';
import { DeleteNoticeModal } from '@/components/DeleteNoticeModal';
import { EditNoticeModal, EditableNotice } from '@/components/EditNoticeModal';
import {
  Search,
  Users,
  UserCheck,
  Briefcase,
  Megaphone,
  Sparkles,
  CheckCircle2,
  ClipboardCheck,
  Bell,
  Clock,
  Trash2,
  Pencil,
} from 'lucide-react';

interface TodaySummary {
  school: {
    id: string;
    name: string;
    code: string;
    academic_year: string;
    enable_fee_alerts: boolean;
    enable_online_fees: boolean;
    enable_ticketing: boolean;
  };
  date: string;
  counts: {
    totalStudents: number;
    totalTeachers: number;
    totalOtherStaff: number;
    totalClasses: number;
  };
  today: {
    studentAttendance: {
      percentage: number;
      present: number;
      absent: number;
      leave: number;
      markedCount: number;
      unmarkedClassesCount: number;
    };
    teacherAttendance: {
      percentage: number;
      present: number;
      absent: number;
      leave: number;
      markedCount: number;
    };
  };
  unmarkedClasses: Array<{
    id: string;
    name: string;
    section: string;
    studentCount: number;
    classTeacherName: string | null;
  }>;
  pendingExams: Array<{
    id: string;
    name: string;
    academic_year: string;
    is_published: boolean;
  }>;
  publishedExamsCount: number;
  notices: Array<{
    id: string;
    title: string;
    body: string;
    priority: string;
    audience: string;
    target_class_id?: string | null;
    target_student_id?: string | null;
    target_user_id?: string | null;
    published_at: string;
    updated_at?: string;
  }>;
}

interface StudentSearchHit {
  id: string;
  full_name: string;
  admission_no: string;
  roll_no: number;
  class: { name: string; section: string };
}

function priorityBadge(priority: string): string {
  if (priority === 'URGENT') return 'bg-red-600 text-white';
  if (priority === 'IMPORTANT') return 'bg-amber-500 text-white';
  return 'bg-blue-100 text-blue-700';
}

function isNoticeEdited(publishedAt: string, updatedAt?: string): boolean {
  if (!updatedAt) return false;
  return new Date(updatedAt).getTime() - new Date(publishedAt).getTime() > 1000;
}

export default function DashboardPage() {
  const router = useRouter();
  const [userInfo, setUserInfo] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [data, setData] = useState<TodaySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StudentSearchHit[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [praiseModalOpen, setPraiseModalOpen] = useState(false);
  const [praiseToast, setPraiseToast] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [editTarget, setEditTarget] = useState<EditableNotice | null>(null);
  const [deletingNotice, setDeletingNotice] = useState(false);

  async function loadDashboard() {
    try {
      const [meRes, summaryRes] = await Promise.all([
        fetch('/api/auth/me'),
        fetch('/api/dashboard/today-summary'),
      ]);
      if (meRes.status === 401 || summaryRes.status === 401) {
        router.push('/login');
        return;
      }
      const me = await meRes.json();
      if (me.user.role !== 'SCHOOL_OWNER' && me.user.role !== 'SUPER_ADMIN') {
        router.push(me.homeRoute || '/login');
        return;
      }
      const summary = await summaryRes.json();
      setUserInfo(me.user);
      setData(summary);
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

  async function handlePublishExam(examId: string) {
    setPublishingId(examId);
    try {
      const res = await fetch('/api/exams', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examId, isPublished: true }),
      });
      if (res.ok) {
        await loadDashboard();
      }
    } finally {
      setPublishingId(null);
    }
  }

  async function handleDeleteNoticeConfirm() {
    if (!deleteTarget) return;
    setDeletingNotice(true);
    try {
      const res = await fetch(`/api/notices/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setDeleteTarget(null);
        await loadDashboard();
      }
    } finally {
      setDeletingNotice(false);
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
      enableTicketing={data.school.enable_ticketing}
    >
      <div className="space-y-6">
        {/* Header & Student 360 Quick Search */}
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
              Principal Control Room &bull; Today: {data.date}
            </p>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              Today&apos;s School Snapshot
            </h1>
            <p className="text-xs text-slate-500">
              Governance &amp; oversight view (AY {data.school.academic_year}). Annual YTD metrics appear inside individual Student &amp; Staff profiles.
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

        {/* 3 Separate Active Headcounts */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
          <Link
            href="/students"
            data-testid="kpi-total-students"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] transition hover:border-orange-300"
          >
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Total Active Students
              </p>
              <Users className="h-4 w-4 text-orange-600" />
            </div>
            <p className="mt-1.5 text-3xl font-black tracking-tight text-slate-900">
              {data.counts.totalStudents}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              Across {data.counts.totalClasses} classes
            </p>
          </Link>

          <Link
            href="/staff"
            data-testid="kpi-total-teachers"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] transition hover:border-orange-300"
          >
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Total Active Teachers
              </p>
              <UserCheck className="h-4 w-4 text-blue-600" />
            </div>
            <p className="mt-1.5 text-3xl font-black tracking-tight text-slate-900">
              {data.counts.totalTeachers}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              Teaching faculty
            </p>
          </Link>

          <Link
            href="/staff"
            data-testid="kpi-total-other-staff"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] transition hover:border-orange-300"
          >
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Total Other Staff
              </p>
              <Briefcase className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-1.5 text-3xl font-black tracking-tight text-slate-900">
              {data.counts.totalOtherStaff}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              Office Clerks &amp; non-teaching staff
            </p>
          </Link>
        </div>

        {/* Today's Attendance KPIs */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
          <div
            data-testid="kpi-today-student-attendance"
            className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Today&apos;s Student Attendance
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <p className="text-3xl font-black tracking-tight text-slate-900">
                {data.today.studentAttendance.markedCount > 0
                  ? `${data.today.studentAttendance.percentage}%`
                  : '—'}
              </p>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  data.today.studentAttendance.unmarkedClassesCount === 0
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {data.today.studentAttendance.unmarkedClassesCount} unmarked{' '}
                {data.today.studentAttendance.unmarkedClassesCount === 1
                  ? 'class'
                  : 'classes'}
              </span>
            </div>
            <p className="mt-1.5 text-xs font-medium text-slate-500">
              Present: {data.today.studentAttendance.present} &bull; Absent:{' '}
              {data.today.studentAttendance.absent} &bull; Leave:{' '}
              {data.today.studentAttendance.leave}
            </p>
          </div>

          <div
            data-testid="kpi-today-teacher-attendance"
            className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Today&apos;s Teacher Attendance
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <p className="text-3xl font-black tracking-tight text-slate-900">
                {data.today.teacherAttendance.markedCount > 0
                  ? `${data.today.teacherAttendance.percentage}%`
                  : '—'}
              </p>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700">
                {data.today.teacherAttendance.markedCount} marked today
              </span>
            </div>
            <p className="mt-1.5 text-xs font-medium text-slate-500">
              Present: {data.today.teacherAttendance.present} &bull; Absent:{' '}
              {data.today.teacherAttendance.absent} &bull; Leave:{' '}
              {data.today.teacherAttendance.leave}
            </p>
          </div>
        </div>

        {/* Quick Actions */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Link
            href="/notices"
            data-testid="quick-action-notice"
            className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-orange-300 hover:bg-orange-50/40"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-100 text-orange-700">
              <Megaphone className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Post Multi-Level Notice
              </p>
              <p className="text-xs text-slate-500">
                INFO, IMPORTANT, or URGENT alerts
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setPraiseModalOpen(true)}
            data-testid="quick-action-praise"
            className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition hover:border-emerald-300 hover:bg-emerald-50/40"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Give Praise
              </p>
              <p className="text-xs text-slate-500">
                Recognize a teacher or student in place
              </p>
            </div>
          </button>

          <Link
            href="/students"
            data-testid="quick-action-students"
            className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-blue-300 hover:bg-blue-50/40"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
              <Search className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Student 360° Directory
              </p>
              <p className="text-xs text-slate-500">
                Profiles, rustication &amp; praise history
              </p>
            </div>
          </Link>
        </section>

        {/* Bottom Grid: Pending Exam Approvals + Unmarked Classes */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section
            data-testid="pending-exams-card"
            className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <ClipboardCheck className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Pending Exam Approvals
                  </h2>
                  <p className="text-xs text-slate-500">
                    {data.publishedExamsCount} published &bull;{' '}
                    {data.pendingExams.length} draft awaiting approval
                  </p>
                </div>
              </div>
            </div>

            {data.pendingExams.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                All exams are published. Marks entry is handled by Clerks &amp; Teachers.
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.pendingExams.map((exam) => (
                  <div
                    key={exam.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {exam.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        AY {exam.academic_year} &bull; Draft
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={publishingId === exam.id}
                      onClick={() => handlePublishExam(exam.id)}
                      data-testid={`publish-exam-${exam.id}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                    >
                      {publishingId === exam.id ? 'Publishing...' : 'Publish Exam'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section
            data-testid="unmarked-classes-card"
            className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]"
          >
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Clock className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Unmarked Classes Today
                </h2>
                <p className="text-xs text-slate-500">
                  Read-only oversight of today&apos;s attendance submission
                </p>
              </div>
            </div>

            {data.unmarkedClasses.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Every class has marked attendance for today.
              </div>
            ) : (
              <div className="space-y-2">
                {data.unmarkedClasses.map((cls) => (
                  <div
                    key={cls.id}
                    className="flex items-center justify-between rounded-xl border border-amber-100 bg-amber-50/50 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {cls.name} - {cls.section}
                      </p>
                      <p className="text-slate-500">
                        {cls.studentCount} students
                        {cls.classTeacherName
                          ? ` • ${cls.classTeacherName}`
                          : ''}
                      </p>
                    </div>
                    <span className="rounded-md bg-amber-100 px-2 py-0.5 font-bold text-amber-800">
                      Pending
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Recent Notices */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Bell className="h-4.5 w-4.5" />
              </span>
              <h2 className="text-base font-bold text-slate-900">
                Recent Notices
              </h2>
            </div>
            <Link
              href="/notices"
              className="text-xs font-bold text-orange-600 hover:underline"
            >
              Manage Notices &rarr;
            </Link>
          </div>
          {data.notices.length === 0 ? (
            <p className="text-xs text-slate-500">No notices posted yet.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {data.notices.map((n) => (
                <div
                  key={n.id}
                  data-testid={`dashboard-notice-${n.id}`}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 transition-all duration-150 hover:border-slate-200"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-xs font-bold text-slate-900">{n.title}</p>
                      {isNoticeEdited(n.published_at, n.updated_at) && (
                        <span
                          data-testid="notice-edited-badge"
                          title={n.updated_at ? `Updated ${n.updated_at.slice(0, 16).replace('T', ' ')}` : 'Edited'}
                          className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                        >
                          Edited
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${priorityBadge(
                          n.priority
                        )}`}
                      >
                        {n.priority}
                      </span>
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                        {n.audience.replace(/_/g, ' ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditTarget(n)}
                        data-testid="edit-notice-btn"
                        aria-label={`Edit notice ${n.title}`}
                        className="ml-1 flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-orange-50 hover:text-orange-600 active:scale-95"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({ id: n.id, title: n.title })
                        }
                        data-testid="delete-notice-btn"
                        aria-label={`Delete notice ${n.title}`}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-red-50 hover:text-red-600 active:scale-95"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Confirmation Toast */}
      {praiseToast && (
        <div
          data-testid="praise-toast"
          className="animate-toast-in fixed bottom-20 right-4 z-[60] flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-600 px-4 py-3 text-xs font-bold text-white shadow-xl md:bottom-6"
        >
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>{praiseToast}</span>
          <button
            type="button"
            onClick={() => setPraiseToast(null)}
            className="ml-2 text-emerald-100 hover:text-white"
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      )}

      <Student360Drawer
        key={selectedStudentId ?? 'student-closed'}
        studentId={selectedStudentId}
        userRole={userInfo?.role}
        onClose={() => setSelectedStudentId(null)}
        onSelectStudent={(id) => setSelectedStudentId(id)}
      />

      {praiseModalOpen && (
        <QuickPraiseModal
          open={praiseModalOpen}
          onClose={() => setPraiseModalOpen(false)}
          onSent={(name) => {
            setPraiseToast(
              `Praise sent to ${name}! They'll see it on their dashboard.`
            );
            setTimeout(() => setPraiseToast(null), 5000);
          }}
        />
      )}

      <EditNoticeModal
        key={editTarget?.id ?? 'edit-notice-closed'}
        notice={editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={() => void loadDashboard()}
      />

      <DeleteNoticeModal
        open={Boolean(deleteTarget)}
        noticeTitle={deleteTarget?.title}
        busy={deletingNotice}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteNoticeConfirm()}
      />
    </AppShell>
  );
}
