'use client';

import React, { useEffect, useState } from 'react';
import { Check, X, Clock, Save, UserCheck } from 'lucide-react';

type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LEAVE';

interface StaffRow {
  id: string;
  loginCode: string;
  fullName: string;
  role: string;
  phone: string | null;
  assignedClasses: string[];
  status: AttendanceStatus;
}

const NEXT_STATUS: Record<AttendanceStatus, AttendanceStatus> = {
  PRESENT: 'ABSENT',
  ABSENT: 'LEAVE',
  LEAVE: 'PRESENT',
};

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function StaffAttendanceCard() {
  const [date, setDate] = useState(todayIsoDate());
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [isMarked, setIsMarked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/staff-attendance?date=${date}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        setSavedBanner(null);
        setError(null);
        setStaff(data.staff || []);
        setIsMarked(Boolean(data.isMarked));
      })
      .catch(() => {
        if (!cancelled) setError('Failed to load staff attendance.');
      });
    return () => {
      cancelled = true;
    };
  }, [date]);

  function toggleStatus(userId: string) {
    setStaff((prev) =>
      prev.map((s) =>
        s.id === userId ? { ...s, status: NEXT_STATUS[s.status] } : s
      )
    );
    setSavedBanner(null);
  }

  async function handleSave() {
    if (staff.length === 0) return;
    setSaving(true);
    setError(null);
    setSavedBanner(null);
    try {
      const res = await fetch('/api/staff-attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date,
          entries: staff.map((s) => ({ userId: s.id, status: s.status })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save staff attendance.');
      } else {
        setIsMarked(true);
        setSavedBanner(`Saved staff attendance for ${staff.length} staff members!`);
      }
    } catch {
      setError('Network error while saving staff attendance.');
    } finally {
      setSaving(false);
    }
  }

  const presentCount = staff.filter((s) => s.status === 'PRESENT').length;
  const absentCount = staff.filter((s) => s.status === 'ABSENT').length;
  const leaveCount = staff.filter((s) => s.status === 'LEAVE').length;

  return (
    <section
      data-testid="staff-attendance-section"
      className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs"
    >
      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <UserCheck className="h-4.5 w-4.5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Mark Staff Attendance
            </h2>
            <p className="text-xs text-slate-500">
              Defaults to Present. Tap only Absent or Leave staff, then Save.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            data-testid="staff-attendance-date"
            className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 outline-none focus:border-orange-500"
          />
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
              isMarked
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                : 'bg-orange-50 text-orange-700 ring-1 ring-orange-200'
            }`}
          >
            {isMarked ? 'Marked' : 'Pending'}
          </span>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs font-bold">
        <span className="text-emerald-700">Present: {presentCount}</span>
        <span className="text-red-600">Absent: {absentCount}</span>
        <span className="text-amber-600">Leave: {leaveCount}</span>
      </div>

      {savedBanner && (
        <div
          data-testid="staff-attendance-saved-banner"
          className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800"
        >
          {savedBanner}
        </div>
      )}

      {error && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {staff.map((s) => {
          const isPresent = s.status === 'PRESENT';
          const isAbsent = s.status === 'ABSENT';
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => toggleStatus(s.id)}
              data-testid={`staff-att-toggle-${s.loginCode}`}
              className={`flex min-h-[60px] items-center justify-between gap-2 rounded-2xl border p-3 text-left transition active:scale-[0.98] ${
                isPresent
                  ? 'border-emerald-200/90 bg-white hover:border-emerald-300'
                  : isAbsent
                  ? 'border-red-300 bg-red-50'
                  : 'border-amber-300 bg-amber-50'
              }`}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900">
                  {s.fullName}
                </p>
                <p className="truncate text-xs text-slate-500">
                  <span className="font-mono font-semibold">{s.loginCode}</span>{' '}
                  &bull; {s.role.replace('_', ' ')}
                </p>
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold ${
                  isPresent
                    ? 'bg-emerald-100 text-emerald-800'
                    : isAbsent
                    ? 'bg-red-600 text-white'
                    : 'bg-amber-500 text-white'
                }`}
              >
                {isPresent && <Check className="h-3.5 w-3.5" />}
                {isAbsent && <X className="h-3.5 w-3.5" />}
                {!isPresent && !isAbsent && <Clock className="h-3.5 w-3.5" />}
                {s.status}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || staff.length === 0}
          data-testid="save-staff-attendance-btn"
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-orange-600 px-5 text-sm font-bold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Staff Attendance'}
        </button>
      </div>
    </section>
  );
}
