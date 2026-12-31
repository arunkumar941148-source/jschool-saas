'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Phone,
  UserRound,
  CalendarCheck,
  Award,
  FileDown,
  Wallet,
  Users,
} from 'lucide-react';

interface StudentProfileData {
  student: {
    id: string;
    fullName: string;
    admissionNo: string;
    rollNo: number;
    className: string;
    section: string;
    loginCode: string | null;
    isActive: boolean;
  };
  parent: {
    name: string;
    phone: string;
    loginCode: string | null;
    siblings: Array<{
      id: string;
      fullName: string;
      admissionNo: string;
      classLabel: string;
    }>;
  };
  attendance: {
    academicYear: string;
    ytdPercentage: number;
    presentDays: number;
    absentDays: number;
    leaveDays: number;
    totalDays: number;
  };
  exams: Array<{
    id: string;
    name: string;
    academicYear: string;
    result: {
      totalObtained: number;
      totalMax: number;
      percentage: number;
      grade: string;
    };
  }>;
  feeModule: {
    enabled: boolean;
    statusLabel: string;
  };
}

interface Student360DrawerProps {
  studentId: string | null;
  onClose: () => void;
  onSelectStudent?: (id: string) => void;
}

export function Student360Drawer({
  studentId,
  onClose,
  onSelectStudent,
}: Student360DrawerProps) {
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!studentId) return;
    let cancelled = false;
    fetch(`/api/students/${studentId}/profile`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load profile');
        return data as StudentProfileData;
      })
      .then((data) => {
        if (!cancelled) {
          setProfile(data);
          setError(null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load profile');
          setProfile(null);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  if (!studentId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        data-testid="student-360-drawer"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-white shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
              Student 360° Profile (Read-Only)
            </p>
            <h2 className="text-base font-extrabold text-slate-900">
              {profile?.student.fullName ?? 'Loading...'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="student-360-close"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
            aria-label="Close student profile"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 p-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {loading || (!profile && !error) ? (
            <p className="text-sm text-slate-500">Loading student profile...</p>
          ) : null}

          {profile && (
            <>
              {/* Basic Details */}
              <section className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <UserRound className="h-3.5 w-3.5 text-orange-600" />
                  Basic Details
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-slate-400">Class</dt>
                    <dd className="font-bold text-slate-900">
                      {profile.student.className} - {profile.student.section}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Roll No</dt>
                    <dd className="font-bold text-slate-900">
                      {profile.student.rollNo}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Admission No</dt>
                    <dd className="font-mono font-semibold text-slate-800">
                      {profile.student.admissionNo}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Login Code</dt>
                    <dd className="font-mono font-bold text-emerald-700">
                      {profile.student.loginCode ?? 'Not issued'}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Parent Contact Details */}
              <section
                data-testid="student-360-parent"
                className="rounded-2xl border border-blue-200/70 bg-blue-50/40 p-4"
              >
                <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-700">
                  <Users className="h-3.5 w-3.5" />
                  Parent / Guardian
                </div>
                <p className="text-sm font-bold text-slate-900">
                  {profile.parent.name}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs">
                  <a
                    href={`tel:${profile.parent.phone}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-blue-700 ring-1 ring-blue-200 transition hover:bg-blue-100"
                  >
                    <Phone className="h-3 w-3" />
                    {profile.parent.phone}
                  </a>
                  {profile.parent.loginCode && (
                    <span className="font-mono font-bold text-slate-600">
                      ID: {profile.parent.loginCode}
                    </span>
                  )}
                </div>

                {profile.parent.siblings.length > 0 && (
                  <div className="mt-3 border-t border-blue-200/60 pt-2.5">
                    <p className="mb-1.5 text-[11px] font-bold text-slate-500">
                      Linked Siblings
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {profile.parent.siblings.map((sib) => (
                        <button
                          key={sib.id}
                          type="button"
                          onClick={() => onSelectStudent?.(sib.id)}
                          className="rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-orange-50 hover:text-orange-700"
                        >
                          {sib.fullName} ({sib.classLabel})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* YTD Attendance */}
              <section
                data-testid="student-360-attendance"
                className="rounded-2xl border border-slate-200/80 bg-white p-4"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <CalendarCheck className="h-3.5 w-3.5 text-emerald-600" />
                    YTD Attendance ({profile.attendance.academicYear})
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-extrabold ${
                      profile.attendance.ytdPercentage < 75
                        ? 'bg-red-100 text-red-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {profile.attendance.ytdPercentage}%
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-emerald-50 p-2">
                    <p className="text-base font-black text-emerald-700">
                      {profile.attendance.presentDays}
                    </p>
                    <p className="text-emerald-800/80">Present</p>
                  </div>
                  <div className="rounded-xl bg-red-50 p-2">
                    <p className="text-base font-black text-red-700">
                      {profile.attendance.absentDays}
                    </p>
                    <p className="text-red-800/80">Absent</p>
                  </div>
                  <div className="rounded-xl bg-amber-50 p-2">
                    <p className="text-base font-black text-amber-700">
                      {profile.attendance.leaveDays}
                    </p>
                    <p className="text-amber-800/80">Leave</p>
                  </div>
                </div>
              </section>

              {/* Published Marksheets */}
              <section
                data-testid="student-360-exams"
                className="rounded-2xl border border-slate-200/80 bg-white p-4"
              >
                <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <Award className="h-3.5 w-3.5 text-orange-600" />
                  Published Marksheets
                </div>
                {profile.exams.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No published exams available yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {profile.exams.map((ex) => (
                      <div
                        key={ex.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3"
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            {ex.name}
                          </p>
                          <p className="text-xs font-semibold text-orange-600">
                            {ex.result.totalObtained}/{ex.result.totalMax} •{' '}
                            {ex.result.percentage}% (Grade {ex.result.grade})
                          </p>
                        </div>
                        <a
                          href={`/api/marks/pdf?examId=${ex.id}&studentId=${profile.student.id}`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-700 ring-1 ring-orange-200 hover:bg-orange-100"
                        >
                          <FileDown className="h-3.5 w-3.5" />
                          PDF
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Fee Status Gate */}
              <section className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4">
                <div className="flex items-start gap-2.5">
                  <Wallet className="mt-0.5 h-4 w-4 text-slate-400" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Fee Status
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {profile.feeModule.statusLabel}
                    </p>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
