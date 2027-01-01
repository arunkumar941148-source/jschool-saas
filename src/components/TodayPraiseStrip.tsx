'use client';

import React, { useEffect, useState } from 'react';
import { Sparkles, Hand } from 'lucide-react';
import {
  PRAISE_VISIBILITY_OPTIONS,
  type PraiseVisibilityValue,
} from '@/lib/praiseMeta';

export interface TodayPraiseItem {
  id: string;
  recipientType: 'STUDENT' | 'TEACHER';
  visibility: PraiseVisibilityValue;
  title: string;
  message: string;
  clapCount: number;
  revokedAt: string | null;
  createdAt: string;
  givenByName: string;
  student: {
    id: string;
    full_name: string;
    admission_no: string;
    classLabel?: string;
  } | null;
  teacher: {
    id: string;
    full_name: string;
    login_code: string;
    role?: string;
  } | null;
}

interface TodayPraiseStripProps {
  role: 'SCHOOL_OWNER' | 'SUPER_ADMIN' | 'ADMIN_CLERK' | 'TEACHER' | 'STUDENT' | 'PARENT';
  studentId?: string;
  refreshKey?: number;
  onGivePraise?: () => void;
}

export function TodayPraiseStrip({
  role,
  studentId,
  refreshKey = 0,
  onGivePraise,
}: TodayPraiseStripProps) {
  const [items, setItems] = useState<TodayPraiseItem[] | null>(null);
  const [clappingId, setClappingId] = useState<string | null>(null);

  const isOwner = role === 'SCHOOL_OWNER' || role === 'SUPER_ADMIN';

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const params = new URLSearchParams({ scope: 'today' });
      if (role === 'PARENT' && studentId) {
        params.set('studentId', studentId);
      }
      const res = await fetch(`/api/praises?${params.toString()}`);
      if (!res.ok) {
        if (!cancelled) setItems([]);
        return;
      }
      const data = await res.json();
      if (!cancelled) {
        setItems((data.praises || []) as TodayPraiseItem[]);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [role, studentId, refreshKey]);

  async function handleClap(id: string) {
    setClappingId(id);
    try {
      const res = await fetch(`/api/praises/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CLAP' }),
      });
      if (res.ok) {
        const data = await res.json();
        setItems((prev) =>
          prev
            ? prev.map((p) =>
                p.id === id ? { ...p, clapCount: data.praise.clapCount } : p
              )
            : prev
        );
      }
    } finally {
      setClappingId(null);
    }
  }

  // While loading, avoid layout shift
  if (items === null) return null;

  // Empty-state rules per praise_visibility_spec.md Section 3
  if (items.length === 0) {
    if (!isOwner) {
      // Hidden completely on TEACHER, ADMIN_CLERK, STUDENT, and PARENT homepages
      return null;
    }
    return (
      <section
        data-testid="today-praise-nudge"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-900 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />
          <span className="font-semibold">
            No praise sent today — Recognize a teacher or student
          </span>
        </div>
        {onGivePraise && (
          <button
            type="button"
            onClick={onGivePraise}
            data-testid="today-praise-nudge-btn"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white transition hover:bg-emerald-700 active:scale-[0.98]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Give Praise
          </button>
        )}
      </section>
    );
  }

  const heading = isOwner
    ? "Today's Recognition"
    : role === 'PARENT'
    ? 'Child Appreciation Today'
    : role === 'STUDENT'
    ? "Today's Praise"
    : "Today's Shoutouts";

  const visibleItems = items.slice(0, 4);

  return (
    <section
      data-testid="today-praise-strip"
      className="rounded-2xl border border-emerald-200/90 bg-gradient-to-r from-emerald-50/90 via-white to-teal-50/70 p-4 shadow-xs"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
          <Sparkles className="h-4 w-4" />
          <span>
            {heading} ({items.length})
          </span>
        </div>
        {isOwner && onGivePraise && (
          <button
            type="button"
            onClick={onGivePraise}
            data-testid="today-praise-give-btn"
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-50 active:scale-[0.98]"
          >
            <Sparkles className="h-3 w-3" />
            Give Praise
          </button>
        )}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {visibleItems.map((p) => {
          const recipientName =
            p.recipientType === 'STUDENT'
              ? p.student?.full_name ?? 'Student'
              : p.teacher?.full_name ?? 'Staff';
          const recipientMeta =
            p.recipientType === 'STUDENT'
              ? p.student?.classLabel ?? 'Student'
              : p.teacher?.role?.replace('_', ' ') ?? 'Staff';
          const visMeta = PRAISE_VISIBILITY_OPTIONS[p.visibility];

          return (
            <div
              key={p.id}
              data-testid={`today-praise-item-${p.id}`}
              className="flex flex-col justify-between rounded-xl border border-emerald-200/70 bg-white p-3 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-slate-900">
                      {recipientName}
                    </p>
                    <p className="truncate text-[10px] font-medium text-slate-500">
                      {recipientMeta}
                    </p>
                  </div>
                  {isOwner && visMeta && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ring-1 ring-inset ${visMeta.badgeClass}`}
                    >
                      {visMeta.label}
                    </span>
                  )}
                </div>
                <span className="mt-2 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  {p.title}
                </span>
                <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">
                  {p.message}
                </p>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                <span className="truncate text-[10px] font-semibold text-emerald-700">
                  — {p.givenByName}
                </span>
                <button
                  type="button"
                  disabled={clappingId === p.id}
                  onClick={() => void handleClap(p.id)}
                  data-testid={`praise-clap-${p.id}`}
                  aria-label="Acknowledge praise"
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 active:scale-95 disabled:opacity-50"
                >
                  <Hand className="h-3 w-3" />
                  <span>{p.clapCount}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
