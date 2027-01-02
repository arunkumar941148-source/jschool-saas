'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  UserCog,
  Clock,
  BookOpen,
  X,
  Plus,
  Trash2,
  CheckCircle2,
  ClipboardCheck,
} from 'lucide-react';

interface SubjectMappingItem {
  id: string;
  teacherId: string;
  teacherName: string;
  teacherLoginCode: string;
}

interface SubjectInfo {
  id: string;
  name: string;
  maxMarks: number;
  mappings: SubjectMappingItem[];
}

interface ClassRow {
  classId: string;
  className: string;
  section: string;
  label: string;
  studentCount: number;
  isOrphan: boolean;
  orphanReason: string | null;
  permanentTeacher: {
    assignmentId: string;
    id: string;
    fullName: string;
    loginCode: string;
    disciplineStatus: string | null;
    suspendedFrom: string | null;
    suspendedTo: string | null;
    suspensionReason: string | null;
  } | null;
  activeActingCover: {
    assignmentId: string;
    id: string;
    fullName: string;
    loginCode: string;
    fromDate: string | null;
    toDate: string | null;
  } | null;
  upcomingActingCover: {
    assignmentId: string;
    id: string;
    fullName: string;
    loginCode: string;
    fromDate: string | null;
    toDate: string | null;
  } | null;
  suggestedCoverDates: {
    fromDate: string | null;
    toDate: string | null;
  } | null;
  subjects: SubjectInfo[];
}

interface TeacherOption {
  id: string;
  fullName: string;
  loginCode: string;
  disciplineStatus: string;
  isActive: boolean;
  suspendedFrom: string | null;
  suspendedTo: string | null;
  permanentClass: { id: string; name: string; section: string } | null;
}

function getTodayIstIso(): string {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export function ClassAssignmentsPanel() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  // Permanent Handover modal state
  const [permModalClass, setPermModalClass] = useState<ClassRow | null>(null);
  const [permTeacherId, setPermTeacherId] = useState('');
  const [permConflict, setPermConflict] = useState<string | null>(null);
  const [permSubmitting, setPermSubmitting] = useState(false);

  // Acting Cover modal state
  const [actingModalClass, setActingModalClass] = useState<ClassRow | null>(null);
  const [actingTeacherId, setActingTeacherId] = useState('');
  const [actingFrom, setActingFrom] = useState(getTodayIstIso());
  const [actingTo, setActingTo] = useState(getTodayIstIso());
  const [actingConflict, setActingConflict] = useState<string | null>(null);
  const [actingSubmitting, setActingSubmitting] = useState(false);

  // Subject Mapping Drawer state
  const [mappingDrawerClass, setMappingDrawerClass] = useState<ClassRow | null>(null);
  const [selectedTeacherBySubject, setSelectedTeacherBySubject] = useState<Record<string, string>>({});
  const [mappingBusy, setMappingBusy] = useState<string | null>(null);

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setToast({ text, tone });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadAssignments = useCallback(async () => {
    const res = await fetch('/api/clerk/class-assignments');
    if (res.ok) {
      const data = await res.json();
      setClasses(data.classes || []);
      setTeachers(data.teachers || []);
      if (mappingDrawerClass) {
        const refreshed = (data.classes || []).find(
          (c: ClassRow) => c.classId === mappingDrawerClass.classId
        );
        if (refreshed) setMappingDrawerClass(refreshed);
      }
    }
    setLoading(false);
  }, [mappingDrawerClass]);

  useEffect(() => {
    let active = true;
    fetch('/api/clerk/class-assignments')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setClasses(data.classes || []);
        setTeachers(data.teachers || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeTeachers = teachers.filter((t) => t.isActive);
  const orphanClasses = classes.filter((c) => c.isOrphan);

  function openPermanentModal(cls: ClassRow) {
    setPermModalClass(cls);
    setPermTeacherId(cls.permanentTeacher?.id ?? activeTeachers[0]?.id ?? '');
    setPermConflict(null);
  }

  function openActingModal(cls: ClassRow) {
    setActingModalClass(cls);
    const candidate = activeTeachers.find(
      (t) => t.id !== cls.permanentTeacher?.id && t.disciplineStatus === 'ACTIVE'
    );
    setActingTeacherId(cls.activeActingCover?.id ?? candidate?.id ?? '');
    setActingFrom(cls.suggestedCoverDates?.fromDate ?? getTodayIstIso());
    setActingTo(cls.suggestedCoverDates?.toDate ?? getTodayIstIso());
    setActingConflict(null);
  }

  async function submitPermanent(forceReassign: boolean) {
    if (!permModalClass || !permTeacherId) return;
    setPermSubmitting(true);
    setPermConflict(null);
    try {
      const res = await fetch('/api/clerk/class-assignments/permanent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classId: permModalClass.classId,
          teacherId: permTeacherId,
          forceReassign,
        }),
      });
      const data = await res.json();
      if (res.status === 409) {
        setPermConflict(data.error || 'Selected teacher already owns another class.');
        return;
      }
      if (!res.ok) {
        setPermConflict(data.error || 'Failed to update Class Teacher.');
        return;
      }
      setPermModalClass(null);
      await loadAssignments();
      showToast(`Permanent Class Teacher updated for ${permModalClass.label}`);
    } finally {
      setPermSubmitting(false);
    }
  }

  async function submitActing(replaceExisting: boolean) {
    if (!actingModalClass || !actingTeacherId || !actingFrom || !actingTo) return;
    setActingSubmitting(true);
    setActingConflict(null);
    try {
      const res = await fetch('/api/clerk/class-assignments/acting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classId: actingModalClass.classId,
          teacherId: actingTeacherId,
          fromDate: actingFrom,
          toDate: actingTo,
          replaceExisting,
        }),
      });
      const data = await res.json();
      if (res.status === 409) {
        setActingConflict(data.error || 'Overlapping acting cover exists.');
        return;
      }
      if (!res.ok) {
        setActingConflict(data.error || 'Failed to assign acting cover.');
        return;
      }
      setActingModalClass(null);
      await loadAssignments();
      showToast(`Acting cover assigned for ${actingModalClass.label}`);
    } finally {
      setActingSubmitting(false);
    }
  }

  async function addSubjectMapping(cls: ClassRow, subjectId: string) {
    const teacherId = selectedTeacherBySubject[subjectId] || activeTeachers[0]?.id;
    if (!teacherId) return;
    setMappingBusy(subjectId);
    try {
      const res = await fetch('/api/clerk/subject-mappings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teacherId, classId: cls.classId, subjectId }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to map subject teacher', 'error');
        return;
      }
      await loadAssignments();
      showToast('Subject teacher mapped');
    } finally {
      setMappingBusy(null);
    }
  }

  async function removeSubjectMapping(mappingId: string) {
    setMappingBusy(mappingId);
    try {
      const res = await fetch(`/api/clerk/subject-mappings/${mappingId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        showToast(data.error || 'Failed to remove mapping', 'error');
        return;
      }
      await loadAssignments();
      showToast('Subject mapping removed');
    } finally {
      setMappingBusy(null);
    }
  }

  const selectedPermTeacher = activeTeachers.find((t) => t.id === permTeacherId);
  const inlinePermWarning =
    selectedPermTeacher?.permanentClass &&
    permModalClass &&
    selectedPermTeacher.permanentClass.id !== permModalClass.classId
      ? `${selectedPermTeacher.fullName} already owns ${selectedPermTeacher.permanentClass.name} - ${selectedPermTeacher.permanentClass.section}.`
      : null;

  return (
    <section
      data-testid="class-assignments-panel"
      className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5"
    >
      {/* Toast */}
      {toast && (
        <div
          data-testid="clerk-assignment-toast"
          className={`fixed right-4 top-20 z-50 flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg animate-toast-in ${
            toast.tone === 'success' ? 'bg-slate-900' : 'bg-red-600'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toast.text}
        </div>
      )}

      {/* Orphan Class Alert Strip */}
      {orphanClasses.length > 0 && (
        <div
          data-testid="orphan-class-alert-strip"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 sm:px-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div className="space-y-0.5">
                <p className="text-sm font-extrabold text-amber-900">
                  {orphanClasses.length === 1
                    ? `${orphanClasses[0].label} needs an Acting Class Teacher`
                    : `${orphanClasses.length} classes need an Acting Class Teacher`}
                </p>
                <p className="text-xs text-amber-800">
                  {orphanClasses
                    .map((c) =>
                      c.orphanReason === 'TEACHER_SUSPENDED'
                        ? `${c.label} (teacher suspended)`
                        : c.orphanReason === 'TEACHER_DISMISSED'
                        ? `${c.label} (teacher dismissed)`
                        : `${c.label} (unassigned)`
                    )
                    .join(' • ')}
                  . Admin Clerks retain fallback attendance access.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openActingModal(orphanClasses[0])}
                data-testid="orphan-assign-cover-btn"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-amber-700"
              >
                <Clock className="h-3.5 w-3.5" />
                Assign Cover
              </button>
              <Link
                href="/attendance"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Mark Fallback Attendance
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">
            Teacher Lifecycle &amp; Class Assignments
          </h2>
          <p className="text-xs text-slate-500">
            1 permanent Class Teacher per class &amp; teacher. Assign temporary acting covers during suspensions and map multiple subject specialists.
          </p>
        </div>
      </div>

      {/* Class Cards / Table */}
      {loading ? (
        <div className="py-6 text-center text-xs text-slate-400">
          Loading class assignments...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {classes.map((cls) => (
            <div
              key={cls.classId}
              data-testid={`assignment-card-${cls.className}-${cls.section}`}
              className={`flex flex-col justify-between gap-4 rounded-2xl border p-4 transition ${
                cls.isOrphan
                  ? 'border-amber-300 bg-amber-50/40'
                  : 'border-slate-200/80 bg-slate-50/40'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      {cls.label}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {cls.studentCount} students • {cls.subjects.length} subjects
                    </p>
                  </div>
                  {cls.isOrphan && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      <AlertTriangle className="h-3 w-3" />
                      Needs Cover
                    </span>
                  )}
                </div>

                {/* Permanent Class Teacher */}
                <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Permanent Class Teacher
                  </p>
                  {cls.permanentTeacher ? (
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900">
                          {cls.permanentTeacher.fullName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {cls.permanentTeacher.loginCode}
                        </p>
                      </div>
                      {cls.permanentTeacher.disciplineStatus !== 'ACTIVE' && (
                        <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                          {cls.permanentTeacher.disciplineStatus}
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1 text-xs font-semibold text-amber-700">
                      Unassigned
                    </p>
                  )}
                </div>

                {/* Active or Upcoming Acting Cover */}
                {(cls.activeActingCover || cls.upcomingActingCover) && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                      {cls.activeActingCover ? 'Active Acting Cover' : 'Upcoming Acting Cover'}
                    </p>
                    {(() => {
                      const cover = cls.activeActingCover ?? cls.upcomingActingCover!;
                      return (
                        <div className="mt-1">
                          <p className="text-xs font-bold text-amber-950">
                            {cover.fullName}{' '}
                            <span className="font-mono text-[11px] font-medium text-amber-800">
                              ({cover.loginCode})
                            </span>
                          </p>
                          <p className="text-[11px] text-amber-800">
                            {cover.fromDate} → {cover.toDate}
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => openPermanentModal(cls)}
                  data-testid={`permanent-handover-btn-${cls.className}-${cls.section}`}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-bold text-slate-700 transition hover:border-orange-300 hover:text-orange-700"
                >
                  <UserCog className="h-3.5 w-3.5" />
                  Handover
                </button>
                <button
                  type="button"
                  onClick={() => openActingModal(cls)}
                  data-testid={`acting-cover-btn-${cls.className}-${cls.section}`}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] font-bold text-amber-800 transition hover:bg-amber-100"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Acting Cover
                </button>
                <button
                  type="button"
                  onClick={() => setMappingDrawerClass(cls)}
                  data-testid={`subject-mappings-btn-${cls.className}-${cls.section}`}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-slate-900 px-2.5 py-2 text-[11px] font-bold text-white transition hover:bg-slate-800"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Manage Subjects ({cls.subjects.reduce((acc, s) => acc + s.mappings.length, 0)})
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL 1: Permanent Handover */}
      {permModalClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs animate-backdrop-in">
          <div
            data-testid="permanent-handover-modal"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl animate-modal-in"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Permanent Handover • {permModalClass.label}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  A teacher can permanently own at most 1 class at a time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPermModalClass(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Select New Permanent Class Teacher
                </label>
                <select
                  value={permTeacherId}
                  onChange={(e) => {
                    setPermTeacherId(e.target.value);
                    setPermConflict(null);
                  }}
                  data-testid="permanent-teacher-select"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                >
                  <option value="">Choose teacher...</option>
                  {activeTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName} ({t.loginCode})
                      {t.permanentClass
                        ? ` — Owns ${t.permanentClass.name}-${t.permanentClass.section}`
                        : ' — Unassigned'}
                    </option>
                  ))}
                </select>
              </div>

              {inlinePermWarning && !permConflict && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    {inlinePermWarning} Saving will prompt for confirmation before reassigning.
                  </span>
                </div>
              )}

              {permConflict && (
                <div
                  data-testid="permanent-conflict-warning"
                  className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800"
                >
                  {permConflict}
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPermModalClass(null)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                Cancel
              </button>
              {permConflict ? (
                <button
                  type="button"
                  disabled={permSubmitting}
                  onClick={() => submitPermanent(true)}
                  data-testid="confirm-force-reassign-btn"
                  className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {permSubmitting ? 'Reassigning...' : 'Confirm Reassign'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={permSubmitting || !permTeacherId}
                  onClick={() => submitPermanent(false)}
                  data-testid="save-permanent-handover-btn"
                  className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                >
                  {permSubmitting ? 'Saving...' : 'Assign Class Teacher'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Acting Cover */}
      {actingModalClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs animate-backdrop-in">
          <div
            data-testid="acting-cover-modal"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl animate-modal-in"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Acting Class Teacher • {actingModalClass.label}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Temporary date-range cover. Reverts automatically after the end date.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActingModalClass(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Acting Substitute Teacher
                </label>
                <select
                  value={actingTeacherId}
                  onChange={(e) => {
                    setActingTeacherId(e.target.value);
                    setActingConflict(null);
                  }}
                  data-testid="acting-teacher-select"
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
                >
                  <option value="">Choose substitute teacher...</option>
                  {activeTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName} ({t.loginCode})
                      {t.disciplineStatus !== 'ACTIVE' ? ` [${t.disciplineStatus}]` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={actingFrom}
                    onChange={(e) => {
                      setActingFrom(e.target.value);
                      setActingConflict(null);
                    }}
                    data-testid="acting-from-date"
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={actingTo}
                    onChange={(e) => {
                      setActingTo(e.target.value);
                      setActingConflict(null);
                    }}
                    data-testid="acting-to-date"
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              {actingModalClass.suggestedCoverDates && (
                <p className="text-[11px] font-medium text-amber-700">
                  Pre-filled from {actingModalClass.permanentTeacher?.fullName}&apos;s suspension dates.
                </p>
              )}

              {actingConflict && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                  {actingConflict}
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActingModalClass(null)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                Cancel
              </button>
              {actingConflict ? (
                <button
                  type="button"
                  disabled={actingSubmitting}
                  onClick={() => submitActing(true)}
                  className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  Replace Cover
                </button>
              ) : (
                <button
                  type="button"
                  disabled={actingSubmitting || !actingTeacherId}
                  onClick={() => submitActing(false)}
                  data-testid="save-acting-cover-btn"
                  className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                >
                  {actingSubmitting ? 'Saving...' : 'Assign Acting Cover'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DRAWER 3: Subject Teacher Mapping Drawer */}
      {mappingDrawerClass && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs animate-backdrop-in">
          <div
            data-testid="subject-mapping-drawer"
            className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl animate-drawer-in"
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
              <div>
                <h3 className="text-base font-extrabold">
                  Subject Mappings • {mappingDrawerClass.label}
                </h3>
                <p className="text-xs text-slate-300">
                  Only mapped teachers can edit draft marks for each subject.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMappingDrawerClass(null)}
                className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {mappingDrawerClass.subjects.map((sub) => (
                <div
                  key={sub.id}
                  className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">{sub.name}</span>
                    <span className="text-[11px] font-medium text-slate-500">
                      Max {sub.maxMarks}
                    </span>
                  </div>

                  {/* Current mapped teachers */}
                  <div className="flex flex-wrap gap-1.5">
                    {sub.mappings.length === 0 ? (
                      <span className="text-xs text-amber-700">No teacher mapped</span>
                    ) : (
                      sub.mappings.map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
                        >
                          {m.teacherName}{' '}
                          <span className="font-mono text-[10px] text-slate-400">
                            ({m.teacherLoginCode})
                          </span>
                          <button
                            type="button"
                            disabled={mappingBusy === m.id}
                            onClick={() => removeSubjectMapping(m.id)}
                            title="Remove mapping"
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>

                  {/* Add teacher */}
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedTeacherBySubject[sub.id] ?? activeTeachers[0]?.id ?? ''}
                      onChange={(e) =>
                        setSelectedTeacherBySubject((prev) => ({
                          ...prev,
                          [sub.id]: e.target.value,
                        }))
                      }
                      className="min-h-[36px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 outline-none focus:border-orange-500"
                    >
                      {activeTeachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.fullName} ({t.loginCode})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={mappingBusy === sub.id}
                      onClick={() => addSubjectMapping(mappingDrawerClass, sub.id)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-orange-600 px-3 text-xs font-bold text-white transition hover:bg-orange-700 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 flex justify-end">
              <button
                type="button"
                onClick={() => setMappingDrawerClass(null)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
