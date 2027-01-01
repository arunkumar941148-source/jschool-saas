'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { DeleteNoticeModal } from '@/components/DeleteNoticeModal';
import { EditNoticeModal, EditableNotice } from '@/components/EditNoticeModal';
import { Megaphone, Plus, Bell, Trash2, Pencil } from 'lucide-react';

type Priority = 'INFO' | 'IMPORTANT' | 'URGENT';
type Audience =
  | 'ALL_SCHOOL'
  | 'SPECIFIC_CLASS'
  | 'STAFF_ONLY'
  | 'SPECIFIC_STUDENT'
  | 'SPECIFIC_PARENT';

interface ClassItem {
  id: string;
  name: string;
  section: string;
}

interface StudentOption {
  id: string;
  full_name: string;
  admission_no: string;
  class: { name: string; section: string };
  parent_links?: Array<{
    parent: { id: string; full_name: string; login_code: string };
  }>;
}

interface NoticeItem {
  id: string;
  title: string;
  body: string;
  priority: Priority;
  audience: Audience;
  category: string;
  target_class_id?: string | null;
  target_student_id?: string | null;
  target_user_id?: string | null;
  published_at: string;
  updated_at?: string;
  target_class?: { name: string; section: string } | null;
  target_student?: { full_name: string; admission_no: string } | null;
  target_user?: { full_name: string; login_code: string } | null;
}

function isNoticeEdited(publishedAt: string, updatedAt?: string): boolean {
  if (!updatedAt) return false;
  return new Date(updatedAt).getTime() - new Date(publishedAt).getTime() > 1000;
}

function priorityStyle(priority: string): string {
  if (priority === 'URGENT') {
    return 'border-red-200 bg-red-50/70';
  }
  if (priority === 'IMPORTANT') {
    return 'border-amber-200 bg-amber-50/60';
  }
  return 'border-slate-200/80 bg-white';
}

function priorityBadge(priority: string): string {
  if (priority === 'URGENT') return 'bg-red-600 text-white';
  if (priority === 'IMPORTANT') return 'bg-amber-500 text-white';
  return 'bg-blue-100 text-blue-700';
}

export default function NoticesPage() {
  const router = useRouter();
  const [school, setSchool] = useState<{
    name: string;
    code: string;
    enable_ticketing?: boolean;
  } | null>(null);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<Priority>('INFO');
  const [audience, setAudience] = useState<Audience>('ALL_SCHOOL');
  const [targetClassId, setTargetClassId] = useState('');
  const [targetStudentId, setTargetStudentId] = useState('');
  const [targetParentId, setTargetParentId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [editTarget, setEditTarget] = useState<EditableNotice | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canDeleteNotice =
    user?.role === 'SCHOOL_OWNER' || user?.role === 'SUPER_ADMIN';

  async function loadAll() {
    const [meRes, noticesRes, clsRes, stRes] = await Promise.all([
      fetch('/api/auth/me'),
      fetch('/api/notices'),
      fetch('/api/classes'),
      fetch('/api/students'),
    ]);
    if (meRes.status === 401) {
      router.push('/login');
      return;
    }
    const me = await meRes.json();
    if (
      me.user.role !== 'SCHOOL_OWNER' &&
      me.user.role !== 'SUPER_ADMIN' &&
      me.user.role !== 'ADMIN_CLERK'
    ) {
      router.push(me.homeRoute || '/login');
      return;
    }
    const [nData, cData, sData] = await Promise.all([
      noticesRes.json(),
      clsRes.ok ? clsRes.json() : { classes: [] },
      stRes.ok ? stRes.json() : { students: [] },
    ]);
    setSchool(me.school);
    setUser(me.user);
    setPendingApprovalsCount(Number(me.pendingApprovalsCount ?? 0));
    setNotices(nData.notices || []);
    setClasses(cData.classes || []);
    setStudents(sData.students || []);
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      await Promise.resolve();
      if (!cancelled) {
        await loadAll();
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parentOptions = Array.from(
    new Map(
      students
        .flatMap((s) => s.parent_links ?? [])
        .map((l) => [l.parent.id, l.parent])
    ).values()
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/notices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          priority,
          audience,
          category: priority === 'URGENT' ? 'EXECUTIVE' : 'ROUTINE',
          targetClassId:
            audience === 'SPECIFIC_CLASS' ? targetClassId || null : null,
          targetStudentId:
            audience === 'SPECIFIC_STUDENT' ? targetStudentId || null : null,
          targetUserId:
            audience === 'SPECIFIC_PARENT' ? targetParentId || null : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to post notice');
        return;
      }
      setTitle('');
      setBody('');
      setSuccess('Notice published successfully.');
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/notices/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || 'Failed to delete notice');
        return;
      }
      setDeleteTarget(null);
      setSuccess('Notice deleted from all dashboards.');
      await loadAll();
    } finally {
      setDeleting(false);
    }
  }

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
      <div className="mb-6">
        <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
          Multi-Level Communications
        </p>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
          Notices &amp; Announcements
        </h1>
        <p className="text-xs text-slate-500">
          Post targeted notices by priority (INFO, IMPORTANT, URGENT) and audience level.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Composer */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] lg:col-span-2">
          <div className="mb-4 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <Megaphone className="h-4.5 w-4.5" />
            </span>
            <h2 className="text-base font-bold text-slate-900">
              Post New Notice
            </h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                data-testid="notice-title-input"
                placeholder="Announcement headline..."
                className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                Message
              </label>
              <textarea
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                data-testid="notice-body-input"
                placeholder="Write the full announcement details..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                  data-testid="notice-priority-select"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-orange-500"
                >
                  <option value="INFO">INFO</option>
                  <option value="IMPORTANT">IMPORTANT</option>
                  <option value="URGENT">URGENT</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Audience
                </label>
                <select
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as Audience)}
                  data-testid="notice-audience-select"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-orange-500"
                >
                  <option value="ALL_SCHOOL">All School</option>
                  <option value="SPECIFIC_CLASS">Specific Class</option>
                  <option value="STAFF_ONLY">Staff Only</option>
                  <option value="SPECIFIC_STUDENT">Specific Student</option>
                  <option value="SPECIFIC_PARENT">Specific Parent</option>
                </select>
              </div>
            </div>

            {audience === 'SPECIFIC_CLASS' && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Target Class
                </label>
                <select
                  value={targetClassId}
                  onChange={(e) => setTargetClassId(e.target.value)}
                  data-testid="notice-class-select"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold"
                >
                  <option value="">Select class...</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - {c.section}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {audience === 'SPECIFIC_STUDENT' && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Target Student
                </label>
                <select
                  value={targetStudentId}
                  onChange={(e) => setTargetStudentId(e.target.value)}
                  data-testid="notice-student-select"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold"
                >
                  <option value="">Select student...</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.admission_no})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {audience === 'SPECIFIC_PARENT' && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Target Parent
                </label>
                <select
                  value={targetParentId}
                  onChange={(e) => setTargetParentId(e.target.value)}
                  data-testid="notice-parent-select"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold"
                >
                  <option value="">Select parent...</option>
                  {parentOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.login_code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {error && (
              <p className="rounded-xl bg-red-50 p-2.5 text-xs font-semibold text-red-700">
                {error}
              </p>
            )}
            {success && (
              <p
                data-testid="notice-success-banner"
                className="rounded-xl bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-700"
              >
                {success}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !title.trim() || !body.trim()}
              data-testid="notice-submit-btn"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-4 text-sm font-bold text-white shadow-sm hover:bg-orange-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {submitting ? 'Publishing...' : 'Publish Notice'}
            </button>
          </form>
        </section>

        {/* Published List */}
        <section className="space-y-3 lg:col-span-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-bold text-slate-900">
              Published Notices ({notices.length})
            </h2>
          </div>

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              Loading notices...
            </div>
          ) : notices.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-400">
              No notices published yet.
            </div>
          ) : (
            notices.map((n) => (
              <article
                key={n.id}
                data-testid={`notice-card-${n.id}`}
                className={`rounded-2xl border p-4 shadow-xs ${priorityStyle(
                  n.priority
                )}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      {n.title}
                    </h3>
                    {isNoticeEdited(n.published_at, n.updated_at) && (
                      <span
                        data-testid="notice-edited-badge"
                        className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800"
                      >
                        Edited{n.updated_at ? ` · ${n.updated_at.slice(0, 16).replace('T', ' ')}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${priorityBadge(
                        n.priority
                      )}`}
                    >
                      {n.priority}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {n.audience.replace(/_/g, ' ')}
                    </span>
                    {canDeleteNotice && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditTarget(n)}
                          data-testid="edit-notice-btn"
                          aria-label={`Edit notice ${n.title}`}
                          className="ml-1 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:bg-orange-50 hover:text-orange-600 active:scale-95"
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
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:bg-red-50 hover:text-red-600 active:scale-95"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                  {n.body}
                </p>
                <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500">
                  {n.target_class && (
                    <span>
                      Class: {n.target_class.name}-{n.target_class.section}
                    </span>
                  )}
                  {n.target_student && (
                    <span>
                      Student: {n.target_student.full_name} (
                      {n.target_student.admission_no})
                    </span>
                  )}
                  {n.target_user && (
                    <span>
                      Parent: {n.target_user.full_name} (
                      {n.target_user.login_code})
                    </span>
                  )}
                </div>
              </article>
            ))
          )}
        </section>
      </div>

      <EditNoticeModal
        key={editTarget?.id ?? 'closed'}
        notice={editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={() => {
          setSuccess('Notice updated.');
          void loadAll();
        }}
      />

      <DeleteNoticeModal
        open={Boolean(deleteTarget)}
        noticeTitle={deleteTarget?.title}
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteConfirm()}
      />
    </AppShell>
  );
}
