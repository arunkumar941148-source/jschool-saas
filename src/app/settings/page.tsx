'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { SlidersHorizontal } from 'lucide-react';

interface SchoolSettings {
  id: string;
  name: string;
  code: string;
  address: string;
  academic_year: string;
  enable_fee_alerts: boolean;
  enable_online_fees: boolean;
  enable_ticketing: boolean;
}

export default function SettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [togglingFlag, setTogglingFlag] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadSettings() {
    const [meRes, settingsRes] = await Promise.all([
      fetch('/api/auth/me'),
      fetch('/api/school/settings'),
    ]);
    if (meRes.status === 401 || settingsRes.status === 401) {
      router.push('/login');
      return;
    }
    const me = await meRes.json();
    if (me.user.role !== 'SCHOOL_OWNER' && me.user.role !== 'SUPER_ADMIN') {
      router.push(me.homeRoute || '/login');
      return;
    }
    const data = await settingsRes.json();
    setUser(me.user);
    setSchool(data.school);
    setPendingApprovalsCount(Number(me.pendingApprovalsCount ?? 0));
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      await Promise.resolve();
      if (!cancelled) {
        await loadSettings();
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleToggle(
    key: 'enableFeeAlerts' | 'enableOnlineFees' | 'enableTicketing',
    current: boolean
  ) {
    setTogglingFlag(key);
    setFeedback(null);
    try {
      const res = await fetch('/api/school/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: !current }),
      });
      if (res.ok) {
        const data = await res.json();
        setSchool(data.school);
        setFeedback('School feature flags updated.');
      }
    } finally {
      setTogglingFlag(null);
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
          Principal Configuration
        </p>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
          School Feature Flags
        </h1>
        <p className="text-xs text-slate-500">
          Control optional Phase 2 modules visible to Parents and Staff.
        </p>
      </div>

      {loading || !school ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading school settings...
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <SlidersHorizontal className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Module Toggles (Owner Only)
                </h2>
                <p className="text-xs text-slate-500">
                  Changes apply immediately across the tenant portal.
                </p>
              </div>
            </div>

            {feedback && (
              <p className="mb-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                {feedback}
              </p>
            )}

            <div className="space-y-3">
              {(
                [
                  {
                    key: 'enableFeeAlerts' as const,
                    label: 'Fee Alerts',
                    description: 'Show fee alert status on Parent Portal',
                    enabled: school.enable_fee_alerts,
                  },
                  {
                    key: 'enableOnlineFees' as const,
                    label: 'Online Fees',
                    description: 'Enable online fee payment placeholder (Phase 2)',
                    enabled: school.enable_online_fees,
                  },
                  {
                    key: 'enableTicketing' as const,
                    label: 'Ticketing Module',
                    description: 'Enable parent-to-school support tickets (Phase 2)',
                    enabled: school.enable_ticketing,
                  },
                ] as const
              ).map((flag) => (
                <button
                  key={flag.key}
                  type="button"
                  disabled={togglingFlag === flag.key}
                  onClick={() => handleToggle(flag.key, flag.enabled)}
                  data-testid={`flag-toggle-${flag.key}`}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition ${
                    flag.enabled
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold">{flag.label}</p>
                    <p className="text-xs opacity-80">{flag.description}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-bold ${
                      flag.enabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {flag.enabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
            <h2 className="mb-4 text-base font-bold text-slate-900">
              School Profile
            </h2>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  School Name
                </dt>
                <dd className="font-bold text-slate-900">{school.name}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  School Code
                </dt>
                <dd className="font-mono font-bold text-orange-700">
                  {school.code}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Academic Year
                </dt>
                <dd className="font-semibold text-slate-800">
                  {school.academic_year}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Address
                </dt>
                <dd className="text-xs text-slate-600">{school.address}</dd>
              </div>
            </dl>
          </section>
        </div>
      )}
    </AppShell>
  );
}
