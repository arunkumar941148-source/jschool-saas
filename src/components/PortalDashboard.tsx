'use client';

import React, { useState } from 'react';
import { LogoutConfirmModal } from '@/components/LogoutConfirmModal';
import { RaiseRequestPanel } from '@/components/RaiseRequestPanel';
import { TodayPraiseStrip } from '@/components/TodayPraiseStrip';
import {
  PRAISE_VISIBILITY_OPTIONS,
  type PraiseVisibilityValue,
} from '@/lib/praiseMeta';
import {
  GraduationCap,
  CalendarCheck,
  Award,
  Bell,
  Wallet,
  FileDown,
  ChevronDown,
  ChevronUp,
  LogOut,
  Users,
  Sparkles,
  ShieldAlert,
} from 'lucide-react';

export interface PortalPayload {
  school: {
    id: string;
    name: string;
    code: string;
    address: string;
    academic_year: string;
    enable_online_fees?: boolean;
    enable_fee_alerts?: boolean;
  };
  student: {
    id: string;
    fullName: string;
    admissionNo: string;
    rollNo: number;
    parentName: string;
    className: string;
    section: string;
  };
  attendance: {
    percentage: number;
    totalDays: number;
    presentDays: number;
    absentDays: number;
    leaveDays: number;
  };
  latestExam: {
    id: string;
    name: string;
    academicYear: string;
    result: {
      totalObtained: number;
      totalMax: number;
      percentage: number;
      grade: string;
      subjects: Array<{
        subjectId: string;
        subjectName: string;
        marksObtained: number;
        maxMarks: number;
        percentage: number;
        grade: string;
      }>;
    };
  } | null;
  rustication?: {
    isActive: boolean;
    isPermanent: boolean;
    from: string | null;
    to: string | null;
    reason: string | null;
  } | null;
  notices: Array<{
    id: string;
    title: string;
    body: string;
    category?: string;
    priority?: string;
    audience?: string;
    published_at: string;
    updated_at?: string;
  }>;
  praises?: Array<{
    id: string;
    visibility?: string;
    title: string;
    message: string;
    clapCount?: number;
    givenByName: string;
    createdAt: string;
  }>;
  feeStatus?: {
    enabled: boolean;
    label: string;
    summary: string;
  };
}

export interface ChildOption {
  id: string;
  fullName: string;
  admissionNo: string;
  rollNo: number;
  className: string;
  section: string;
}

function AttendanceRing({
  percentage,
  testId,
}: {
  percentage: number;
  testId: string;
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 75
      ? 'stroke-emerald-500'
      : clamped >= 60
      ? 'stroke-amber-500'
      : 'stroke-red-500';

  return (
    <div className="relative mx-auto my-2.5 flex h-24 w-24 items-center justify-center">
      <svg
        className="h-24 w-24 -rotate-90"
        viewBox="0 0 100 100"
        aria-hidden="true"
      >
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          strokeWidth="8.5"
          className="stroke-slate-100"
        />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          strokeWidth="8.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          className={`${strokeColor} transition-all duration-500 ease-out`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          data-testid={testId}
          className="text-xl font-black tracking-tight text-slate-900"
        >
          {percentage}%
        </span>
      </div>
    </div>
  );
}

interface PortalDashboardProps {
  variant: 'parent' | 'student';
  data: PortalPayload;
  userLoginCode?: string;
  childrenList?: ChildOption[];
  selectedChildId?: string;
  onSelectChild?: (studentId: string) => void;
}

export function PortalDashboard({
  variant,
  data,
  userLoginCode,
  childrenList,
  selectedChildId,
  onSelectChild,
}: PortalDashboardProps) {
  const [showSubjects, setShowSubjects] = useState(true);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const isParent = variant === 'parent';

  async function handleLogoutConfirm() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      // Full reload clears Next.js 16 cached client state between role sessions
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/login');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-12">
      {/* LPU Touch-Inspired Top Header Card */}
      <div className="bg-gradient-to-br from-orange-600 via-orange-500 to-amber-500 px-4 pb-12 pt-6 text-white shadow-md">
        <div className="mx-auto max-w-lg">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 shadow-xs ring-1 ring-white/25 backdrop-blur-sm">
                <GraduationCap className="h-5 w-5 text-white" />
              </div>
              <div>
                <p className="text-sm font-extrabold tracking-tight sm:text-base">
                  {data.school.name}
                </p>
                <p className="text-[11px] font-medium text-orange-100">
                  AY {data.school.academic_year} • {data.school.code}
                  {userLoginCode ? ` • ${userLoginCode}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setConfirmLogoutOpen(true)}
              data-testid="logout-btn"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-bold text-white ring-1 ring-white/25 backdrop-blur-xs transition hover:bg-white/25"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>

          {/* Multi-Child Switcher (PARENT only when 2+ children) */}
          {isParent && childrenList && childrenList.length > 1 && onSelectChild && (
            <div
              data-testid="parent-child-switcher"
              className="mt-4 rounded-2xl bg-white/15 p-2.5 ring-1 ring-white/20 backdrop-blur-xs"
            >
              <p className="mb-2 flex items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-orange-100">
                <Users className="h-3.5 w-3.5" />
                Switch Child
              </p>
              <div className="flex flex-wrap gap-2">
                {childrenList.map((child) => {
                  const active = child.id === selectedChildId;
                  return (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() => onSelectChild(child.id)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                        active
                          ? 'bg-white text-orange-700 shadow-xs'
                          : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {child.fullName} ({child.className}-{child.section})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Student Summary Banner */}
          <div
            data-testid={isParent ? 'parent-student-header' : 'student-header'}
            className="mt-4 rounded-2xl bg-white/15 p-4 ring-1 ring-white/20 backdrop-blur-sm"
          >
            <h1 className="text-lg font-extrabold tracking-tight sm:text-xl">
              {data.student.fullName}
            </h1>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-orange-50">
              <span>
                {data.student.className} - {data.student.section}
              </span>
              <span>• Roll {data.student.rollNo}</span>
              <span>• {data.student.admissionNo}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Tile Grid */}
      <div className="mx-auto -mt-7 max-w-lg space-y-4 px-4">
        {/* Rustication Alert Banner */}
        {data.rustication?.isActive && (
          <div
            data-testid={
              isParent ? 'parent-rustication-banner' : 'student-rustication-banner'
            }
            className="flex items-start gap-2.5 rounded-2xl border border-red-300 bg-red-50 p-4 text-red-900 shadow-[0_4px_20px_-4px_rgba(220,38,38,0.18)]"
          >
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-red-700">
                {data.rustication.isPermanent
                  ? 'Permanent Rustication Notice'
                  : 'Temporary Rustication / Suspension Notice'}
              </p>
              <p className="mt-1 text-xs font-medium text-red-900">
                {data.rustication.reason ||
                  'Please contact the school principal regarding this disciplinary notice.'}
              </p>
              {!data.rustication.isPermanent &&
                data.rustication.from &&
                data.rustication.to && (
                  <p className="mt-1 font-mono text-[11px] font-bold text-red-700">
                    Dates: {data.rustication.from.slice(0, 10)} →{' '}
                    {data.rustication.to.slice(0, 10)}
                  </p>
                )}
            </div>
          </div>
        )}

        {/* Conditional Today's Praise Strip (hidden completely when 0 praises today) */}
        <TodayPraiseStrip
          role={isParent ? 'PARENT' : 'STUDENT'}
          studentId={isParent ? data.student.id : undefined}
        />

        {/* Praise / Appreciation Card */}
        {data.praises && data.praises.length > 0 && (
          <div
            data-testid={isParent ? 'parent-praise-card' : 'student-praise-card'}
            className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50 p-4 shadow-[0_4px_20px_-4px_rgba(16,185,129,0.14)]"
          >
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
              <Sparkles className="h-4 w-4" />
              Praise &amp; Appreciation from Principal
            </div>
            <div className="space-y-2">
              {data.praises.map((p) => {
                const visMeta = p.visibility
                  ? PRAISE_VISIBILITY_OPTIONS[p.visibility as PraiseVisibilityValue]
                  : null;
                return (
                  <div
                    key={p.id}
                    className="rounded-xl bg-white/90 p-3 ring-1 ring-emerald-200/70"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-slate-900">
                        {p.title}
                      </p>
                      {visMeta && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ring-1 ring-inset ${visMeta.badgeClass}`}
                        >
                          {visMeta.label}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{p.message}</p>
                    <div className="mt-1 flex items-center justify-between text-[10px] font-semibold text-emerald-700">
                      <span>— {p.givenByName}</span>
                      {typeof p.clapCount === 'number' && p.clapCount > 0 && (
                        <span className="text-slate-500">
                          {p.clapCount} acknowledged
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
          {/* Attendance Tile */}
          <div
            data-testid={
              isParent ? 'parent-attendance-ring' : 'student-attendance-ring'
            }
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_20px_-4px_rgba(15,23,42,0.08)]"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Attendance
              </span>
              <CalendarCheck className="h-4 w-4 text-emerald-500" />
            </div>

            <AttendanceRing
              percentage={data.attendance.percentage}
              testId={
                isParent ? 'parent-attendance-pct' : 'student-attendance-pct'
              }
            />

            <p className="text-center text-[11px] font-semibold text-slate-500">
              {data.attendance.presentDays}P • {data.attendance.absentDays}A •{' '}
              {data.attendance.leaveDays}L
            </p>
          </div>

          {/* Latest Exam Summary Tile */}
          <div
            data-testid={
              isParent ? 'parent-results-tile' : 'student-results-tile'
            }
            className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_20px_-4px_rgba(15,23,42,0.08)]"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Latest Result
                </span>
                <Award className="h-4 w-4 text-orange-500" />
              </div>

              {data.latestExam ? (
                <>
                  <p
                    data-testid={
                      isParent ? 'parent-marks-total' : 'student-marks-total'
                    }
                    className="mt-3 text-2xl font-black tracking-tight text-slate-900"
                  >
                    {data.latestExam.result.totalObtained}/
                    {data.latestExam.result.totalMax}
                  </p>
                  <p
                    data-testid={
                      isParent ? 'parent-marks-pct' : 'student-marks-pct'
                    }
                    className="mt-1 text-sm font-bold text-orange-600"
                  >
                    {data.latestExam.result.percentage}% • Grade{' '}
                    {data.latestExam.result.grade}
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-500">
                    {data.latestExam.name}
                  </p>
                </>
              ) : (
                <p className="mt-4 text-xs font-medium text-slate-500">
                  No published exams yet.
                </p>
              )}
            </div>

            {data.latestExam && (
              <a
                href={`/api/marks/pdf?examId=${data.latestExam.id}&studentId=${data.student.id}`}
                data-testid={
                  isParent ? 'parent-download-pdf' : 'student-download-pdf'
                }
                className="mt-3 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-700 ring-1 ring-inset ring-orange-200/80 transition hover:bg-orange-100"
              >
                <FileDown className="h-3.5 w-3.5" />
                PDF Marksheet
              </a>
            )}
          </div>
        </div>

        {/* Subject Breakdown Card */}
        {data.latestExam && (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_20px_-4px_rgba(15,23,42,0.06)]">
            <button
              type="button"
              onClick={() => setShowSubjects((v) => !v)}
              className="flex w-full items-center justify-between text-left"
            >
              <span className="text-sm font-bold text-slate-900">
                Subject-Wise Breakdown
              </span>
              {showSubjects ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {showSubjects && (
              <div className="mt-3 divide-y divide-slate-100">
                {data.latestExam.result.subjects.map((sub) => (
                  <div
                    key={sub.subjectId}
                    className="flex items-center justify-between py-2.5 text-sm"
                  >
                    <span className="font-semibold text-slate-800">
                      {sub.subjectName}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-slate-900">
                        {sub.marksObtained}/{sub.maxMarks}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
                        {sub.percentage}% ({sub.grade})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Notices Tile */}
        <div
          data-testid={
            isParent ? 'parent-notices-tile' : 'student-notices-tile'
          }
          className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_20px_-4px_rgba(15,23,42,0.06)]"
        >
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Bell className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-bold text-slate-900">
              Notices & Updates
            </h2>
          </div>

          {data.notices.length === 0 ? (
            <p className="text-xs text-slate-500">No announcements yet.</p>
          ) : (
            <div className="space-y-2.5">
              {data.notices.map((n) => {
                const isUrgent = n.priority === 'URGENT';
                const isImportant = n.priority === 'IMPORTANT';
                const isEdited =
                  n.updated_at &&
                  new Date(n.updated_at).getTime() -
                    new Date(n.published_at).getTime() >
                    1000;
                return (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-3 ${
                      isUrgent
                        ? 'border-red-200 bg-red-50/70'
                        : isImportant
                        ? 'border-amber-200 bg-amber-50/60'
                        : 'border-slate-100 bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-xs font-bold text-slate-900">{n.title}</p>
                        {isEdited && (
                          <span
                            data-testid="notice-edited-badge"
                            className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                          >
                            Edited
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {n.priority && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              isUrgent
                                ? 'bg-red-600 text-white'
                                : isImportant
                                ? 'bg-amber-500 text-white'
                                : 'bg-blue-100 text-blue-700'
                            }`}
                          >
                            {n.priority}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {n.body}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Requests / Complaints Submission & Tracking */}
        <RaiseRequestPanel studentId={data.student.id} />

        {/* Fee Status Tile — PARENT ONLY and ONLY when feature flag is enabled */}
        {isParent && data.feeStatus?.enabled && (
          <div
            data-testid="parent-fee-tile"
            className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-4 shadow-[0_4px_20px_-4px_rgba(15,23,42,0.05)]"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Wallet className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Fee Status
                </p>
                <p className="text-sm font-bold text-slate-900">
                  {data.feeStatus.label}
                </p>
                <p className="text-xs text-slate-600">
                  {data.feeStatus.summary}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <LogoutConfirmModal
        open={confirmLogoutOpen}
        busy={loggingOut}
        onCancel={() => setConfirmLogoutOpen(false)}
        onConfirm={() => void handleLogoutConfirm()}
      />
    </div>
  );
}
