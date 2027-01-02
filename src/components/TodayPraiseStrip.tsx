'use client';

import React, { useEffect, useState } from 'react';
import { Sparkles, Hand, ChevronDown, ChevronUp, X } from 'lucide-react';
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
  /** Optional all-time praises to merge into ONE single section without duplicates. */
  archivePraises?: TodayPraiseItem[];
  /** Heading used when 0 praises were sent today and only earlier praises exist. */
  archiveTitle?: string;
  /** Optional wrapper data-testid for pages that expose a unified praise section test hook. */
  sectionTestId?: string;
}

function getPraiseDismissKey(
  role: string,
  studentId?: string
): string {
  // Asia/Kolkata calendar date (UTC+05:30)
  const istDate = new Date(Date.now() + 5.5 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  return `jschool_praise_dismissed:${istDate}:${role}:${studentId ?? 'self'}`;
}

export function TodayPraiseStrip({
  role,
  studentId,
  refreshKey = 0,
  onGivePraise,
  archivePraises,
  archiveTitle = 'Principal Appreciation',
  sectionTestId,
}: TodayPraiseStripProps) {
  const [items, setItems] = useState<TodayPraiseItem[] | null>(null);
  const [clappingId, setClappingId] = useState<string | null>(null);
  const [clapOverrides, setClapOverrides] = useState<Record<string, number>>({});
  const [showEarlier, setShowEarlier] = useState(false);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  const storageKey = getPraiseDismissKey(role, studentId);
  const isOwner = role === 'SCHOOL_OWNER' || role === 'SUPER_ADMIN';

  // Read dismissal state asynchronously per role/day/student
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        if (window.localStorage.getItem(storageKey) === '1') {
          setDismissedKey(storageKey);
        } else {
          setDismissedKey(null);
        }
      } catch {
        setDismissedKey(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [storageKey]);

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

  function handleDismiss() {
    setDismissedKey(storageKey);
    try {
      window.localStorage.setItem(storageKey, '1');
    } catch {
      // Non-blocking if storage is unavailable
    }
  }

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
        const nextCount = data.praise.clapCount as number;
        setClapOverrides((prev) => ({ ...prev, [id]: nextCount }));
        setItems((prev) =>
          prev
            ? prev.map((p) => (p.id === id ? { ...p, clapCount: nextCount } : p))
            : prev
        );
      }
    } finally {
      setClappingId(null);
    }
  }

  // Hide while loading or if user dismissed shoutouts for today
  if (items === null || dismissedKey === storageKey) return null;

  const todayIds = new Set(items.map((p) => p.id));
  const earlierItems = (archivePraises ?? []).filter((p) => !todayIds.has(p.id));

  const dismissBtn = (
    <button
      type="button"
      onClick={handleDismiss}
      data-testid="dismiss-praise-strip-btn"
      aria-label="Dismiss shoutouts for today"
      title="Skip for today"
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-emerald-700/70 transition hover:bg-emerald-100 hover:text-emerald-900"
    >
      <X className="h-4 w-4" />
    </button>
  );

  const renderCard = (p: TodayPraiseItem, testIdPrefix: string) => {
    const recipientName =
      p.recipientType === 'STUDENT'
        ? p.student?.full_name ?? 'Student'
        : p.teacher?.full_name ?? 'Staff';
    const recipientMeta =
      p.recipientType === 'STUDENT'
        ? p.student?.classLabel ?? p.student?.admission_no ?? 'Student'
        : p.teacher?.login_code ?? 'Staff';
    const visMeta = PRAISE_VISIBILITY_OPTIONS[p.visibility];
    const displayClaps = clapOverrides[p.id] ?? p.clapCount;

    return (
      <div
        key={p.id}
        data-testid={`${testIdPrefix}-${p.id}`}
        className="flex flex-col justify-between gap-2 rounded-xl border border-emerald-200/70 bg-white/95 p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="truncate text-xs font-extrabold text-slate-900">
              {recipientName}
            </span>
            {visMeta && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${visMeta.badgeClass}`}
              >
                {visMeta.label}
              </span>
            )}
          </div>
          <p className="text-[11px] font-semibold text-emerald-700">{p.title}</p>
          <p className="line-clamp-2 text-[11px] text-slate-600">{p.message}</p>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
          <span className="truncate text-[10px] font-medium text-slate-400">
            {recipientMeta} • By {p.givenByName}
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
            <span>{displayClaps}</span>
          </button>
        </div>
      </div>
    );
  };

  // Empty-state rules per praise_visibility_spec.md Section 3
  if (items.length === 0) {
    if (earlierItems.length > 0) {
      const visibleEarlier = showEarlier ? earlierItems : earlierItems.slice(0, 4);
      return (
        <section
          data-testid={sectionTestId ?? 'archive-praise-card'}
          className="rounded-2xl border border-emerald-200/90 bg-gradient-to-r from-emerald-50/90 via-white to-teal-50/70 p-4 shadow-xs"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
              <Sparkles className="h-4 w-4" />
              <span>
                {archiveTitle} ({earlierItems.length})
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {earlierItems.length > 4 && (
                <button
                  type="button"
                  onClick={() => setShowEarlier((v) => !v)}
                  data-testid="earlier-praise-toggle"
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-50"
                >
                  {showEarlier ? (
                    <>
                      Show less <ChevronUp className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <>
                      Show all ({earlierItems.length}) <ChevronDown className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              )}
              {dismissBtn}
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {visibleEarlier.map((p) => renderCard(p, 'archive-praise-item'))}
          </div>
        </section>
      );
    }

    if (!isOwner) {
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
        <div className="flex items-center gap-1.5">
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
          {dismissBtn}
        </div>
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

  const strip = (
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
        <div className="flex items-center gap-1.5">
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
          {dismissBtn}
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {visibleItems.map((p) => renderCard(p, 'today-praise-item'))}
      </div>

      {earlierItems.length > 0 && (
        <div className="mt-3 border-t border-emerald-200/70 pt-3">
          <button
            type="button"
            onClick={() => setShowEarlier((v) => !v)}
            data-testid="earlier-praise-toggle"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 transition hover:text-emerald-900"
          >
            {showEarlier ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            <span>
              {showEarlier
                ? 'Hide earlier appreciation'
                : `Earlier appreciation (${earlierItems.length})`}
            </span>
          </button>
          {showEarlier && (
            <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {earlierItems.map((p) => renderCard(p, 'archive-praise-item'))}
            </div>
          )}
        </div>
      )}
    </section>
  );

  return sectionTestId ? <div data-testid={sectionTestId}>{strip}</div> : strip;
}
