'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import {
  BookOpen,
  Users,
  ClipboardCheck,
  FileSpreadsheet,
  Table,
  Clock,
  ArrowRight,
  Home,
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

interface SectionsPayload {
  school: { id: string; name: string; code: string; academic_year: string };
  teacher: { fullName: string; loginCode: string };
  activeExam: { id: string; name: string; isPublished: boolean } | null;
  homeroom: {
    classId: string;
    className: string;
    section: string;
    label: string;
    isActing: boolean;
    actingUntil: string | null;
    studentCount: number;
    todayAttendance: { isMarked: boolean; present: number; absent: number };
  } | null;
  mappedSubjects: MappedSubjectCard[];
}

export default function TeacherSectionsPage() {
  const router = useRouter();
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [data, setData] = useState<SectionsPayload | null>(null);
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
      const res = await fetch('/api/teacher/dashboard');
      if (cancelled) return;
      setUser(me.user);
      if (res.ok) {
        setData((await res.json()) as SectionsPayload);
      }
      setLoading(false);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <AppShell
      schoolName={data?.school.name}
      schoolCode={data?.school.code}
      userName={user?.fullName ?? data?.teacher.fullName}
      userRole={user?.role ?? 'TEACHER'}
      userLoginCode={user?.loginCode ?? data?.teacher.loginCode}
    >
      <div data-testid="teacher-sections-page" className="space-y-6">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              My Mapped Sections &amp; Subjects
            </h1>
            <p className="text-sm text-slate-500">
              View your homeroom assignment and every subject/section mapped to you by the Admin Clerk.
            </p>
          </div>
          {data?.activeExam && (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-xs">
              <FileSpreadsheet className="h-3.5 w-3.5 text-orange-600" />
              Active Exam: {data.activeExam.name}
            </span>
          )}
        </div>

        {loading ? (
          <div className="animate-pulse space-y-4">
            <div className="h-28 rounded-2xl bg-white" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="h-40 rounded-2xl bg-white" />
              <div className="h-40 rounded-2xl bg-white" />
              <div className="h-40 rounded-2xl bg-white" />
            </div>
          </div>
        ) : (
          <>
            {/* Homeroom Assignment Card */}
            {data?.homeroom && (
              <section
                data-testid="sections-homeroom-card"
                className="rounded-2xl border border-slate-800 bg-slate-900 p-5 text-white shadow-sm"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {data.homeroom.isActing ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                          <Clock className="h-3 w-3" />
                          Acting Cover
                          {data.homeroom.actingUntil
                            ? ` • Until ${data.homeroom.actingUntil}`
                            : ''}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/30 bg-orange-500/20 px-2.5 py-0.5 text-[11px] font-bold text-orange-200">
                          <Home className="h-3 w-3" />
                          Permanent Homeroom
                        </span>
                      )}
                      <span className="text-xs text-slate-400">
                        {data.homeroom.studentCount} Students
                      </span>
                    </div>
                    <h2 className="text-lg font-extrabold">{data.homeroom.label}</h2>
                    <p className="text-xs text-slate-300">
                      {data.homeroom.todayAttendance.isMarked
                        ? `Today's attendance saved (${data.homeroom.todayAttendance.present} Present, ${data.homeroom.todayAttendance.absent} Absent)`
                        : "Today's attendance is still pending."}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Link
                      href="/attendance"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-orange-500"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      Attendance
                    </Link>
                    <Link
                      href={`/marks?tab=consolidated&classId=${data.homeroom.classId}`}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-700"
                    >
                      <Table className="h-3.5 w-3.5 text-orange-400" />
                      Consolidated Sheet
                    </Link>
                    <Link
                      href={`/students?classId=${data.homeroom.classId}`}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-700"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Roster &amp; 360°
                    </Link>
                  </div>
                </div>
              </section>
            )}

            {/* Mapped Subject Sections Grid */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                  <BookOpen className="h-4 w-4 text-orange-600" />
                  Subject Teaching Mappings ({data?.mappedSubjects.length ?? 0})
                </h2>
              </div>

              {!data || data.mappedSubjects.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                  <BookOpen className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-bold text-slate-700">
                    No subject sections mapped yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Ask your Admin Clerk to map your assigned classes and subjects in the Clerk Desk.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {data.mappedSubjects.map((m) => {
                    const pct =
                      m.studentCount > 0
                        ? Math.min(100, Math.round((m.enteredCount / m.studentCount) * 100))
                        : 0;
                    const isDone = m.statusLabel === 'Completed';
                    return (
                      <div
                        key={m.id}
                        data-testid={`mapped-section-card-${m.className}-${m.section}-${m.subjectName}`}
                        className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:border-orange-300 hover:shadow-sm"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                              {m.classLabel}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                isDone
                                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/60'
                                  : m.enteredCount > 0
                                  ? 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200/60'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {m.statusLabel}
                            </span>
                          </div>

                          <div>
                            <h3 className="text-base font-extrabold text-slate-900">
                              {m.subjectName}
                            </h3>
                            <p className="text-xs text-slate-500">
                              {m.studentCount} active students • Max {m.maxMarks} marks
                            </p>
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] font-semibold text-slate-500">
                              <span>Draft marks progress</span>
                              <span>
                                {m.enteredCount}/{m.studentCount} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  isDone ? 'bg-emerald-500' : 'bg-orange-500'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <Link
                            href={`/marks?classId=${m.classId}`}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-orange-700"
                          >
                            Enter Marks
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                          <Link
                            href={`/students?classId=${m.classId}`}
                            className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                          >
                            Roster
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
