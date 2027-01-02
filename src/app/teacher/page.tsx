'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import {
  TodayPraiseStrip,
  type TodayPraiseItem,
} from '@/components/TodayPraiseStrip';
import { RaiseRequestPanel } from '@/components/RaiseRequestPanel';
import {
  CheckCircle2,
  BookOpen,
  Calendar,
  Clock,
  ArrowRight,
  ClipboardCheck,
  Table,
  FileSpreadsheet,
  Users,
  Megaphone,
  ShieldAlert,
  AlertCircle,
} from 'lucide-react';

interface MappedSubjectCard {
  id: string;
  classId: string;
  className: string;
  section: string;
  classLabel: string;
  subjectId: string;
  subjectName: string;
  maxMarks: number;
  studentCount: number;
  enteredCount: number;
  statusLabel: string;
}

interface TeacherDashboardData {
  date: string;
  todayIst: string;
  school: { id: string; name: string; code: string; academic_year: string };
  teacher: {
    id: string;
    fullName: string;
    loginCode: string;
    isSuspended: boolean;
    suspensionReason: string | null;
  };
  activeExam: {
    id: string;
    name: string;
    academicYear: string;
    isPublished: boolean;
  } | null;
  homeroom: {
    classId: string;
    className: string;
    section: string;
    label: string;
    isActing: boolean;
    actingFrom: string | null;
    actingUntil: string | null;
    studentCount: number;
    todayAttendance: {
      date: string;
      isMarked: boolean;
      present: number;
      absent: number;
      leave: number;
      rusticated: number;
    };
    students: Array<{
      id: string;
      ytdPercentage: number;
      isRusticated: boolean;
    }>;
  } | null;
  mappedSubjects: MappedSubjectCard[];
  notices: Array<{
    id: string;
    title: string;
    body: string;
    priority: string;
    audience: string;
    publishedAt: string;
  }>;
}

export default function TeacherHomePage() {
  const router = useRouter();
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [dashboard, setDashboard] = useState<TeacherDashboardData | null>(null);
  const [praises, setPraises] = useState<TodayPraiseItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const meRes = await fetch('/api/auth/me');
      if (meRes.status === 401) {
        router.push('/login');
        return;
      }
      const me = await meRes.json();
      if (me.user.role !== 'TEACHER') {
        window.location.replace(me.homeRoute || '/login');
        return;
      }
      const [dashRes, praiseRes] = await Promise.all([
        fetch('/api/teacher/dashboard'),
        fetch('/api/praises'),
      ]);
      if (cancelled) return;
      setUser(me.user);
      if (dashRes.ok) {
        setDashboard((await dashRes.json()) as TeacherDashboardData);
      }
      if (praiseRes.ok) {
        const pData = await praiseRes.json();
        setPraises((pData.praises || []) as TodayPraiseItem[]);
      }
      setLoading(false);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (loading || !dashboard) {
    return (
      <AppShell
        userName={user?.fullName}
        userRole={user?.role}
        userLoginCode={user?.loginCode}
      >
        <div className="animate-pulse space-y-5">
          <div className="space-y-2">
            <div className="h-7 w-56 rounded-lg bg-slate-200" />
            <div className="h-4 w-80 rounded bg-slate-100" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="h-24 rounded-2xl bg-white" />
            <div className="h-24 rounded-2xl bg-white" />
            <div className="h-24 rounded-2xl bg-white" />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="h-44 rounded-2xl bg-white" />
            <div className="h-44 rounded-2xl bg-white" />
          </div>
        </div>
      </AppShell>
    );
  }

  const firstName =
    dashboard.teacher.fullName.split(' ')[0] || dashboard.teacher.fullName;
  const homeroom = dashboard.homeroom;
  const uniqueSubjects = Array.from(
    new Set(dashboard.mappedSubjects.map((m) => m.subjectName))
  );
  const completedMappings = dashboard.mappedSubjects.filter(
    (m) => m.statusLabel === 'Completed'
  ).length;
  const lowAttendanceCount = homeroom
    ? homeroom.students.filter((s) => s.ytdPercentage < 75).length
    : 0;
  const rusticatedCount = homeroom?.todayAttendance.rusticated ?? 0;

  return (
    <AppShell
      schoolName={dashboard.school.name}
      schoolCode={dashboard.school.code}
      userName={user?.fullName ?? dashboard.teacher.fullName}
      userRole={user?.role ?? 'TEACHER'}
      userLoginCode={user?.loginCode ?? dashboard.teacher.loginCode}
    >
      <div data-testid="teacher-home-dashboard" className="space-y-6">
        {/* 1. Unified Today's Praise Strip (hides when 0 praises today, Clap toggle) */}
        <TodayPraiseStrip
          role="TEACHER"
          archivePraises={praises}
          archiveTitle="Principal Appreciation"
          sectionTestId="teacher-praise-card"
        />

        {/* 2. Suspension Banner (if active today) */}
        {dashboard.teacher.isSuspended && (
          <div
            data-testid="teacher-suspended-banner"
            className="flex items-start gap-2.5 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div>
              <p className="font-extrabold">Account Suspended</p>
              <p className="text-xs">
                {dashboard.teacher.suspensionReason ||
                  'You are temporarily suspended and cannot mark attendance.'}
              </p>
            </div>
          </div>
        )}

        {/* 3. Clean Greeting & Role Subtitle */}
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Good day, {firstName}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {homeroom ? (
                <>
                  {homeroom.isActing && (
                    <span
                      data-testid="acting-cover-pill"
                      className="mr-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800"
                    >
                      <Clock className="h-3 w-3" />
                      Acting Cover
                      {homeroom.actingUntil ? ` • Until ${homeroom.actingUntil}` : ''}
                    </span>
                  )}
                  Class Teacher of{' '}
                  <span className="font-bold text-orange-700">{homeroom.label}</span>
                  {uniqueSubjects.length > 0 && (
                    <> • {uniqueSubjects.join(', ')}</>
                  )}
                </>
              ) : (
                <>
                  Subject Teacher Only
                  {uniqueSubjects.length > 0 && (
                    <>
                      {' '}
                      •{' '}
                      <span className="font-semibold text-slate-700">
                        {uniqueSubjects.join(', ')}
                      </span>
                    </>
                  )}
                </>
              )}
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-xs">
            <Calendar className="h-3.5 w-3.5 text-orange-600" />
            AY {dashboard.school.academic_year}
          </span>
        </div>

        {/* 4. Three Clickable KPI Summary Cards (navigate straight to respective tab) */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
          <Link
            href="/attendance"
            data-testid="kpi-attendance-link"
            className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-orange-300 hover:shadow-sm"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  Today&apos;s Attendance
                </p>
                <p className="mt-0.5 truncate text-sm font-extrabold text-slate-900">
                  {!homeroom
                    ? 'Not Assigned'
                    : homeroom.todayAttendance.isMarked
                    ? `${homeroom.todayAttendance.present} Present • ${homeroom.todayAttendance.absent} Absent`
                    : `Pending • ${homeroom.label}`}
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-orange-600" />
          </Link>

          <Link
            href="/sections"
            data-testid="kpi-sections-link"
            className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-orange-300 hover:shadow-sm"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                <BookOpen className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  My Mapped Sections
                </p>
                <p className="mt-0.5 truncate text-sm font-extrabold text-slate-900">
                  {dashboard.mappedSubjects.length} Mapping
                  {dashboard.mappedSubjects.length === 1 ? '' : 's'} •{' '}
                  {completedMappings}/{dashboard.mappedSubjects.length} Done
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-orange-600" />
          </Link>

          <Link
            href="/marks"
            data-testid="kpi-exam-link"
            className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-orange-300 hover:shadow-sm"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">Active Exam</p>
                <p className="mt-0.5 truncate text-sm font-extrabold text-slate-900">
                  {dashboard.activeExam
                    ? dashboard.activeExam.name
                    : 'No Active Exam'}
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-orange-600" />
          </Link>
        </section>

        {/* 5. High-Contrast Summary Action Cards (redirect to dedicated tabs) */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Card A: Morning Attendance (Class Teacher / Acting Cover only) */}
          {homeroom && (
            <div className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 text-white shadow-sm sm:p-6">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  {homeroom.isActing ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                      <Clock className="h-3 w-3" />
                      Acting Cover
                      {homeroom.actingUntil ? ` • Until ${homeroom.actingUntil}` : ''}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/30 bg-orange-500/20 px-2.5 py-0.5 text-[11px] font-bold text-orange-200">
                      Homeroom {homeroom.label}
                    </span>
                  )}
                  <span className="text-xs font-medium text-slate-400">
                    {homeroom.studentCount} Students
                  </span>
                </div>
                <h2 className="text-lg font-extrabold tracking-tight">
                  Morning Attendance
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  {homeroom.todayAttendance.isMarked
                    ? `Marked today: ${homeroom.todayAttendance.present} Present, ${homeroom.todayAttendance.absent} Absent, ${homeroom.todayAttendance.leave} Leave.`
                    : `Roll call for ${homeroom.label} has not been saved yet today.`}
                  {rusticatedCount > 0 && ` (${rusticatedCount} locked)`}
                </p>
              </div>
              <Link
                href="/attendance"
                data-testid="home-open-attendance-btn"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-orange-500 sm:w-fit"
              >
                <ClipboardCheck className="h-4 w-4" />
                {homeroom.todayAttendance.isMarked
                  ? 'Review Attendance'
                  : 'Mark Morning Attendance'}
              </Link>
            </div>
          )}

          {/* Card B: Marks & Consolidated Sheet */}
          <div className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-[11px] font-bold text-orange-700">
                  <FileSpreadsheet className="h-3 w-3" />
                  Exam Marks
                </span>
                <span className="text-xs font-medium text-slate-400">
                  {dashboard.activeExam?.isPublished ? 'Published' : 'Draft'}
                </span>
              </div>
              <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
                Marks Entry &amp; Consolidated Sheet
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {homeroom
                  ? `Enter draft marks for your mapped subjects, or inspect the read-only consolidated marksheet for ${homeroom.label}.`
                  : 'Enter draft marks strictly for the sections and subjects mapped to you.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/marks"
                data-testid="home-open-marks-btn"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Enter My Marks
              </Link>
              {homeroom && (
                <Link
                  href={`/marks?tab=consolidated&classId=${homeroom.classId}`}
                  data-testid="home-open-consolidated-btn"
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700"
                >
                  <Table className="h-3.5 w-3.5" />
                  Consolidated Sheet
                </Link>
              )}
            </div>
          </div>

          {/* Card C: Mapped Sections Preview */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-slate-900">
                  My Mapped Sections
                </h2>
                <Link
                  href="/sections"
                  data-testid="home-view-sections-link"
                  className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:underline"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {dashboard.mappedSubjects.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No sections mapped yet. Contact your Admin Clerk.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {dashboard.mappedSubjects.slice(0, 6).map((m) => (
                    <Link
                      key={m.id}
                      href={`/marks?classId=${m.classId}`}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition hover:border-orange-300 hover:bg-orange-50"
                    >
                      <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {m.className.replace('Class ', '')}-{m.section}
                      </span>
                      <span>{m.subjectName}</span>
                      <span
                        className={`h-2 w-2 rounded-full ${
                          m.statusLabel === 'Completed'
                            ? 'bg-emerald-500'
                            : 'bg-amber-400'
                        }`}
                      />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Card D: Class Roster Quick Card (Homeroom only) */}
          {homeroom && (
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                    <Users className="h-4 w-4 text-orange-600" />
                    Homeroom Roster ({homeroom.label})
                  </h2>
                  {lowAttendanceCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                      <AlertCircle className="h-3 w-3" />
                      {lowAttendanceCount} below 75%
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-500">
                  {homeroom.studentCount} active students with read-only Student 360° profiles, parent contacts, and YTD attendance.
                </p>
              </div>
              <Link
                href={`/students?classId=${homeroom.classId}`}
                data-testid="home-open-roster-btn"
                className="inline-flex min-h-[40px] w-fit items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700"
              >
                Open Roster &amp; View 360°
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </section>

        {/* 6. Compact Recent Notices */}
        <section
          data-testid="teacher-recent-notices"
          className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs"
        >
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Megaphone className="h-4 w-4 text-orange-600" />
              Recent School Notices
            </h2>
          </div>
          {dashboard.notices.length === 0 ? (
            <p className="p-5 text-center text-xs text-slate-500">
              No recent notices.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {dashboard.notices.slice(0, 3).map((n) => (
                <div
                  key={n.id}
                  className="flex items-start justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0">
                    <div className="mb-0.5 flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          n.priority === 'URGENT'
                            ? 'bg-red-100 text-red-700'
                            : n.priority === 'IMPORTANT'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-orange-50 text-orange-700'
                        }`}
                      >
                        {n.priority}
                      </span>
                      <span className="truncate text-sm font-bold text-slate-900">
                        {n.title}
                      </span>
                    </div>
                    <p className="line-clamp-1 text-xs text-slate-500">{n.body}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {new Date(n.publishedAt).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 7. Raise Request / Complaint (collapsed by default) */}
        <RaiseRequestPanel />
      </div>
    </AppShell>
  );
}
