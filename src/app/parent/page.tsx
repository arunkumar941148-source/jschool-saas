'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  PortalDashboard,
  type ChildOption,
  type PortalPayload,
} from '@/components/PortalDashboard';

export default function ParentDashboardPage() {
  const router = useRouter();
  const [loginCode, setLoginCode] = useState<string | undefined>();
  const [children, setChildren] = useState<ChildOption[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [payload, setPayload] = useState<PortalPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      const [meRes, childrenRes] = await Promise.all([
        fetch('/api/auth/me'),
        fetch('/api/parent/children'),
      ]);
      if (meRes.status === 401 || childrenRes.status === 401) {
        router.push('/login');
        return;
      }
      const me = await meRes.json();
      if (me.user.role !== 'PARENT') {
        router.push(me.homeRoute || '/login');
        return;
      }
      setLoginCode(me.user.loginCode);
      const data = await childrenRes.json();
      const list: ChildOption[] = data.children || [];
      setChildren(list);
      if (list.length > 0) {
        setSelectedChildId(list[0].id);
      } else {
        setError('No children are currently linked to this parent account.');
      }
    }
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedChildId) return;
    fetch(`/api/parent/children/${selectedChildId}/dashboard`)
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || 'Failed to load child dashboard');
        }
        return res.json();
      })
      .then((data) => {
        setPayload(data);
        setError(null);
      })
      .catch((e) => setError(e.message));
  }, [selectedChildId]);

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
        Loading parent dashboard...
      </div>
    );
  }

  return (
    <PortalDashboard
      variant="parent"
      data={payload}
      userLoginCode={loginCode}
      childrenList={children}
      selectedChildId={selectedChildId}
      onSelectChild={setSelectedChildId}
    />
  );
}
