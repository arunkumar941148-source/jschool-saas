'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  PortalDashboard,
  type PortalPayload,
} from '@/components/PortalDashboard';

export default function StudentDashboardPage() {
  const router = useRouter();
  const [loginCode, setLoginCode] = useState<string | undefined>();
  const [payload, setPayload] = useState<PortalPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      const [meRes, dashRes] = await Promise.all([
        fetch('/api/auth/me'),
        fetch('/api/student/dashboard'),
      ]);
      if (meRes.status === 401 || dashRes.status === 401) {
        router.push('/login');
        return;
      }
      const me = await meRes.json();
      if (me.user.role !== 'STUDENT') {
        router.push(me.homeRoute || '/login');
        return;
      }
      setLoginCode(me.user.loginCode);
      if (!dashRes.ok) {
        const err = await dashRes.json();
        setError(err.error || 'Failed to load student dashboard');
        return;
      }
      setPayload(await dashRes.json());
    }
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-sm rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <p className="text-sm font-bold text-red-700">{error}</p>
        </div>
      </div>
    );
  }

  if (!payload) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 text-sm text-slate-500">
        Loading student dashboard...
      </div>
    );
  }

  return (
    <PortalDashboard
      variant="student"
      data={payload}
      userLoginCode={loginCode}
    />
  );
}
