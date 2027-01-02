'use client';

import React, { useEffect, useState } from 'react';
import { Sparkles, X, Search, Check, ShieldCheck } from 'lucide-react';
import {
  PRAISE_VISIBILITY_OPTIONS,
  STUDENT_VISIBILITY_OPTIONS,
  TEACHER_VISIBILITY_OPTIONS,
  getDefaultVisibilityForRecipient,
  type PraiseVisibilityValue,
} from '@/lib/praiseMeta';

export interface PraiseRecipientOption {
  id: string;
  name: string;
  subtitle: string;
}

export interface InitialPraiseRecipient {
  type: 'TEACHER' | 'STUDENT';
  id: string;
  name: string;
  subtitle: string;
}

interface QuickPraiseModalProps {
  open: boolean;
  onClose: () => void;
  onSent: (recipientName: string, visibility?: PraiseVisibilityValue) => void;
  initialRecipient?: InitialPraiseRecipient | null;
  allowedRecipientTypes?: Array<'TEACHER' | 'STUDENT'>;
}

const TEACHER_PRESETS = [
  'Outstanding Teaching',
  'Punctuality',
  'Student Mentorship',
  'Event Support',
];

const STUDENT_PRESETS = [
  'Academic Excellence',
  'Best Attendance',
  'Great Discipline',
  'Helpful Attitude',
];

export function QuickPraiseModal({
  open,
  onClose,
  onSent,
  initialRecipient = null,
  allowedRecipientTypes = ['TEACHER', 'STUDENT'],
}: QuickPraiseModalProps) {
  const defaultType: 'TEACHER' | 'STUDENT' =
    initialRecipient?.type ??
    (allowedRecipientTypes.includes('TEACHER') ? 'TEACHER' : 'STUDENT');

  const [recipientType, setRecipientType] = useState<'TEACHER' | 'STUDENT'>(
    defaultType
  );
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<PraiseRecipientOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<PraiseRecipientOption | null>(
    initialRecipient
      ? {
          id: initialRecipient.id,
          name: initialRecipient.name,
          subtitle: initialRecipient.subtitle,
        }
      : null
  );
  const [selectedTitle, setSelectedTitle] = useState<string>(
    defaultType === 'TEACHER' ? TEACHER_PRESETS[0] : STUDENT_PRESETS[0]
  );
  const [visibility, setVisibility] = useState<PraiseVisibilityValue>(
    getDefaultVisibilityForRecipient(defaultType)
  );
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  useEffect(() => {
    if (!open || initialRecipient) return;
    const trimmed = query.trim();
    let cancelled = false;
    const timer = setTimeout(() => {
      setSearching(true);
      const url =
        recipientType === 'TEACHER'
          ? `/api/staff?role=TEACHER${trimmed ? `&q=${encodeURIComponent(trimmed)}` : ''}`
          : `/api/students${trimmed ? `?search=${encodeURIComponent(trimmed)}` : ''}`;

      fetch(url)
        .then((r) => (r.ok ? r.json() : {}) as Promise<{
          staff?: Array<{
            id: string;
            full_name: string;
            login_code: string;
            role: string;
            assigned_classes?: string[];
          }>;
          students?: Array<{
            id: string;
            full_name: string;
            roll_no: number;
            class: { name: string; section: string };
          }>;
        }>)
        .then((data) => {
          if (cancelled) return;
          if (recipientType === 'TEACHER') {
            const list = data.staff ?? [];
            setOptions(
              list
                .filter((s) => s.role !== 'SCHOOL_OWNER')
                .slice(0, 8)
                .map((s) => ({
                  id: s.id,
                  name: s.full_name,
                  subtitle: [
                    s.assigned_classes?.length
                      ? s.assigned_classes.join(', ')
                      : null,
                    s.login_code,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                }))
            );
          } else {
            const list = data.students ?? [];
            setOptions(
              list.slice(0, 8).map((st) => ({
                id: st.id,
                name: st.full_name,
                subtitle: `${st.class.name}-${st.class.section} · Roll ${String(
                  st.roll_no
                ).padStart(2, '0')}`,
              }))
            );
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, recipientType, query, initialRecipient]);

  if (!open) return null;

  const presets = recipientType === 'TEACHER' ? TEACHER_PRESETS : STUDENT_PRESETS;
  const visibilityChoices =
    recipientType === 'TEACHER'
      ? TEACHER_VISIBILITY_OPTIONS
      : STUDENT_VISIBILITY_OPTIONS;

  function switchType(next: 'TEACHER' | 'STUDENT') {
    if (next === recipientType) return;
    setRecipientType(next);
    setSelected(null);
    setQuery('');
    setOptions([]);
    setSelectedTitle(next === 'TEACHER' ? TEACHER_PRESETS[0] : STUDENT_PRESETS[0]);
    setVisibility(getDefaultVisibilityForRecipient(next));
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) {
      setError(`Please select a ${recipientType.toLowerCase()} first.`);
      return;
    }
    if (!selectedTitle.trim()) {
      setError('Please pick a praise badge.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const note =
        message.trim() ||
        `Recognized for ${selectedTitle.trim()}. Keep up the great work!`;
      const res = await fetch('/api/praises', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientType,
          visibility,
          ...(recipientType === 'STUDENT'
            ? { studentId: selected.id }
            : { userId: selected.id }),
          title: selectedTitle.trim(),
          message: note,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to send praise.');
        return;
      }
      onSent(selected.name, visibility);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={() => !submitting && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-praise-title"
      data-testid="quick-praise-modal"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="quick-praise-title"
                className="text-base font-extrabold text-slate-900"
              >
                Give Praise / Appreciation
              </h2>
              <p className="text-[11px] text-slate-500">
                Visible immediately on their dashboard
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            data-testid="close-praise-modal-btn"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close praise modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Step 1: Recipient Type */}
          {!initialRecipient && allowedRecipientTypes.length > 1 && (
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                1. Recipient Type
              </p>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => switchType('TEACHER')}
                  data-testid="praise-type-teacher"
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                    recipientType === 'TEACHER'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Teacher
                </button>
                <button
                  type="button"
                  onClick={() => switchType('STUDENT')}
                  data-testid="praise-type-student"
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition ${
                    recipientType === 'STUDENT'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Student
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Searchable Recipient */}
          <div>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {initialRecipient ? 'Recipient' : '2. Select Recipient'}
            </p>
            {selected ? (
              <div
                data-testid="praise-selected-recipient"
                className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {selected.name}
                  </p>
                  <p className="text-xs text-slate-600">{selected.subtitle}</p>
                </div>
                {!initialRecipient && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(null);
                      setQuery('');
                    }}
                    className="text-xs font-bold text-emerald-700 hover:underline"
                  >
                    Change
                  </button>
                )}
              </div>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  data-testid="praise-recipient-search"
                  placeholder={
                    recipientType === 'TEACHER'
                      ? 'Search teacher by name or ID...'
                      : 'Search student by name, roll, or adm no...'
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
                <div
                  data-testid="praise-recipient-options"
                  className="mt-1.5 max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1"
                >
                  {searching ? (
                    <p className="px-3 py-2 text-xs text-slate-400">
                      Searching...
                    </p>
                  ) : options.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-slate-400">
                      No matching {recipientType.toLowerCase()}s found.
                    </p>
                  ) : (
                    options.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSelected(opt);
                          setError(null);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition hover:bg-emerald-50"
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            {opt.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {opt.subtitle}
                          </p>
                        </div>
                        <Check className="h-3.5 w-3.5 text-emerald-600 opacity-0 group-hover:opacity-100" />
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Step 3: 1-Tap Preset Chips + Optional Note */}
          <div>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {initialRecipient ? 'Select Badge' : '3. Pick a Badge'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((chip) => {
                const active = selectedTitle === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setSelectedTitle(chip)}
                    data-testid={`praise-chip-${chip.toLowerCase().replace(/\s+/g, '-')}`}
                    className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? 'border-emerald-500 bg-emerald-600 text-white shadow-xs'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Personal Note (Optional)
            </label>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              data-testid="praise-note-input"
              placeholder="Add a quick word of appreciation..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
          </div>

          {/* Step 4: Visibility Scope & Audience Transparency */}
          <div>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {initialRecipient ? 'Who Can See This' : '4. Who Can See This'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {visibilityChoices.map((vis) => {
                const meta = PRAISE_VISIBILITY_OPTIONS[vis];
                const active = visibility === vis;
                return (
                  <button
                    key={vis}
                    type="button"
                    onClick={() => setVisibility(vis)}
                    data-testid={`praise-visibility-${vis.toLowerCase()}`}
                    className={`rounded-full border px-3 py-1.5 text-xs font-bold transition active:scale-[0.98] ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-slate-50'
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
            <p
              data-testid="praise-visibility-helper"
              className="mt-2 flex items-start gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200/70"
            >
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
              <span>{PRAISE_VISIBILITY_OPTIONS[visibility].helperText}</span>
            </p>
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selected}
              data-testid="praise-send-btn"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {submitting ? 'Sending...' : 'Send Praise'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
