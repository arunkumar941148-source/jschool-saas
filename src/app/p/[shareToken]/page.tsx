'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  GraduationCap,
  CalendarCheck,
  Award,
  Bell,
  Wallet,
  FileDown,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface ParentPayload {
  school: {
    name: string;
    code: string;
    address: string;
    academic_year: string;
    enable_online_fees: boolean;
    enable_fee_alerts: boolean;
  };
  student: {
    fullName: string;
    admissionNo: string;
    rollNo: number;
    parentName: string;
    className: string;
    section: string;
    shareToken: string;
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
  notices: Array<{
    id: string;
    title: string;
    body: string;
    published_at: string;
  }>;
}

function ParentPortalSkeleton() {
  return (
    <div className="min-h-screen bg-slate-100 pb-10">
      <div className="bg-gradient-to-br from-orange-600 to-orange-500 px-4 pb-12 pt-6 shadow-md">
        <div className="mx-auto max-w-lg animate-pulse">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-white/25" />
            <div className="space-y-1.5">
              <div className="h-3.5 w-36 rounded-md bg-white/30" />
              <div className="h-2.5 w-24 rounded-md bg-white/20" />
            </div>
          </div>
          <div className="mt-5 rounded-2xl bg-white/15 p-4">
            <div className="h-5 w-44 rounded-md bg-white/30" />
            <div className="mt-2.5 flex gap-3">
              <div className="h-3 w-20 rounded-md bg-white/20" />
              <div className="h-3 w-16 rounded-md bg-white/20" />
              <div className="h-3 w-24 rounded-md bg-white/20" />
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto -mt-7 max-w-lg animate-pulse space-y-4 px-4">
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="h-3 w-20 rounded bg-slate-200" />
              <div className="h-4 w-4 rounded bg-slate-200" />
            </div>
            <div className="my-3 flex justify-center">
              <div className="h-24 w-24 rounded-full border-8 border-slate-100 bg-slate-50" />
            </div>
            <div className="mx-auto h-3 w-28 rounded bg-slate-100" />
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="h-3 w-24 rounded bg-slate-200" />
              <div className="h-4 w-4 rounded bg-slate-200" />
            </div>
            <div className="mt-4 h-7 w-24 rounded-md bg-slate-200" />
            <div className="mt-2 h-4 w-32 rounded bg-slate-100" />
            <div className="mt-3 h-3 w-20 rounded bg-slate-100" />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="h-4 w-40 rounded bg-slate-200" />
            <div className="h-9 w-28 rounded-xl bg-slate-200" />
          </div>
          <div className="mt-4 space-y-3">
            <div className="h-4 w-full rounded bg-slate-100" />
            <div className="h-4 w-full rounded bg-slate-100" />
            <div className="h-4 w-5/6 rounded bg-slate-100" />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="mb-3 h-4 w-32 rounded bg-slate-200" />
          <div className="space-y-2.5">
            <div className="h-14 w-full rounded-xl bg-slate-100" />
            <div className="h-14 w-full rounded-xl bg-slate-100" />
          </div>
        </div>
      </div>
    </div>
  );
}

function AttendanceRing({ percentage }: { percentage: number }) {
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
          data-testid="parent-attendance-pct"
          className="text-xl font-black tracking-tight text-slate-900"
        >
          {percentage}%
        </span>
      </div>
    </div>
  );
}

function ParentWebLinkContent() {
  const params = useParams<{ shareToken: string }>();
  const shareToken = params.shareToken;
  const [data, setData] = useState<ParentPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSubjects, setShowSubjects] = useState(true);

  useEffect(() => {
    fetch(`/api/parent/${shareToken}`)
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || 'Link not found');
        }
        return res.json();
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [shareToken]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <p className="text-base font-bold text-slate-900">{error}</p>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
            Parent and student access now uses the unified sign-in code portal.
          </p>
          <a
            href="/login"
            className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-xl bg-orange-600 px-5 py-2 text-xs font-bold text-white transition hover:bg-orange-700"
          >
            Go to Unified Login
          </a>
        </div>
      </div>
    );
  }

  if (!data) {
    return <ParentPortalSkeleton />;
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-10">
      {/* LPU Touch-Inspired Top Header Card */}
      <div className="bg-gradient-to-br from-orange-600 via-orange-500 to-amber-500 px-4 pb-12 pt-6 text-white shadow-md">
        <div className="mx-auto max-w-lg">
          <div className="flex items-center justify-between">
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
                </p>
              </div>
            </div>
          </div>

          <div
            data-testid="parent-student-header"
            className="mt-5 rounded-2xl bg-white/15 p-4 ring-1 ring-white/20 backdrop-blur-sm"
          >
            <p className="text-lg font-extrabold tracking-tight">
              {data.student.fullName}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-orange-50">
              <span>
                {data.student.className} - {data.student.section}
              </span>
              <span>Roll No: {data.student.rollNo}</span>
              <span>Adm: {data.student.admissionNo}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Tile Grid */}
      <div className="mx-auto -mt-7 max-w-lg space-y-4 px-4">
        {/* Row 1: Attendance & Marks Summary Tiles */}
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
          {/* 1. Attendance Tile with Circular SVG Progress Ring */}
          <div
            data-testid="parent-attendance-tile"
            className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.08)]"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Attendance
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <CalendarCheck className="h-3.5 w-3.5" />
              </span>
            </div>

            <AttendanceRing percentage={data.attendance.percentage} />

            <div className="space-y-1 text-center text-[11px] font-semibold text-slate-500">
              <div className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
                Present: {data.attendance.presentDays} days
              </div>
              <div>
                Absent: {data.attendance.absentDays} • Leave:{' '}
                {data.attendance.leaveDays}
              </div>
            </div>
          </div>

          {/* 2. Marks / Result Summary Tile */}
          <div
            data-testid="parent-marks-tile"
            className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.08)]"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Latest Result
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
                <Award className="h-3.5 w-3.5" />
              </span>
            </div>
            {data.latestExam ? (
              <div className="my-auto py-2">
                <p
                  data-testid="parent-marks-total"
                  className="text-2xl font-black tracking-tight text-slate-900"
                >
                  {data.latestExam.result.totalObtained}/
                  {data.latestExam.result.totalMax}
                </p>
                <p
                  data-testid="parent-marks-pct"
                  className="mt-1 text-sm font-bold text-orange-600"
                >
                  {data.latestExam.result.percentage.toFixed(2)}% (Grade{' '}
                  {data.latestExam.result.grade})
                </p>
                <p className="mt-2 truncate rounded-lg bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-500">
                  {data.latestExam.name}
                </p>
              </div>
            ) : (
              <div className="my-auto py-6 text-center">
                <p className="text-xs font-medium text-slate-400">
                  No published exam yet
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Exam Subject Breakdown & PDF Download */}
        {data.latestExam && (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.08)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowSubjects((v) => !v)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl pr-2 text-left text-sm font-bold text-slate-900 transition hover:text-orange-600"
              >
                <span>{data.latestExam.name} Breakdown</span>
                {showSubjects ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                )}
              </button>

              <a
                href={`/api/parent/${shareToken}/pdf?examId=${data.latestExam.id}`}
                data-testid="parent-download-pdf"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-orange-700 active:scale-[0.98]"
              >
                <FileDown className="h-4 w-4" />
                PDF Marksheet
              </a>
            </div>

            {showSubjects && (
              <div className="mt-2 divide-y divide-slate-100">
                {data.latestExam.result.subjects.map((sub) => (
                  <div
                    key={sub.subjectId}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs sm:text-sm"
                  >
                    <span className="font-semibold text-slate-700">
                      {sub.subjectName}
                    </span>
                    <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
                      <span className="font-bold text-slate-900">
                        {sub.marksObtained} / {sub.maxMarks}
                      </span>
                      <span className="w-10 text-right text-xs font-medium text-slate-500">
                        {sub.percentage.toFixed(0)}%
                      </span>
                      <span className="min-w-[28px] rounded-md bg-blue-50 px-1.5 py-0.5 text-center text-[11px] font-bold text-blue-700">
                        {sub.grade}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. Notices / Updates Tile */}
        <div
          data-testid="parent-notices-tile"
          className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.08)]"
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
            <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs font-medium text-slate-400">
              No recent notices.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.notices.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5"
                >
                  <p className="text-xs font-bold text-slate-900 sm:text-sm">
                    {n.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {n.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 4. Fee Status Tile (Feature-Flagged Placeholder) */}
        <div
          data-testid="parent-fee-tile"
          className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/80 p-4"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-700">Fee Status</p>
              <p className="text-xs text-slate-500">
                {data.school.enable_online_fees
                  ? 'Fee module active'
                  : 'Active when Fee Module enabled'}
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500">
            Phase 2
          </span>
        </div>
      </div>
    </div>
  );
}

export default function ParentWebLinkPage() {
  return (
    <Suspense fallback={<ParentPortalSkeleton />}>
      <ParentWebLinkContent />
    </Suspense>
  );
}
