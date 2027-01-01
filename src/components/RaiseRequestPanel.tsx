'use client';

import React, { useEffect, useState } from 'react';
import { MessageSquarePlus, Send, X } from 'lucide-react';

type RequestCategory =
  | 'LEAVE'
  | 'COMPLAINT'
  | 'SUGGESTION'
  | 'DOCUMENT_REQUEST'
  | 'OTHER';

interface MyRequestItem {
  id: string;
  category: RequestCategory;
  subject: string;
  description: string;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
  replyNote: string | null;
  createdAt: string;
}

function statusPill(status: string): string {
  if (status === 'RESOLVED') return 'bg-emerald-100 text-emerald-700';
  if (status === 'IN_REVIEW') return 'bg-amber-100 text-amber-800';
  return 'bg-blue-100 text-blue-700';
}

interface RaiseRequestPanelProps {
  studentId?: string;
}

export function RaiseRequestPanel({ studentId }: RaiseRequestPanelProps) {
  const [enabled, setEnabled] = useState(false);
  const [requests, setRequests] = useState<MyRequestItem[]>([]);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<RequestCategory>('COMPLAINT');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function loadRequests() {
    const res = await fetch('/api/requests');
    if (!res.ok) return;
    const data = await res.json();
    setEnabled(Boolean(data.enabled));
    setRequests(data.requests || []);
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      await Promise.resolve();
      if (!cancelled) await loadRequests();
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) setOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting]);

  if (!enabled) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          subject: subject.trim(),
          description: description.trim(),
          studentId: studentId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not submit request');
        return;
      }
      setSubject('');
      setDescription('');
      setSuccess('Your request has been sent to the Principal.');
      await loadRequests();
      setOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      data-testid="raise-request-panel"
      className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_20px_-4px_rgba(15,23,42,0.06)]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
            <MessageSquarePlus className="h-4 w-4" />
          </span>
          <h2 className="text-sm font-bold text-slate-900">
            Requests &amp; Complaints
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            setSuccess(null);
            setError(null);
            setOpen(true);
          }}
          data-testid="open-raise-request-btn"
          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-orange-600 px-3 text-xs font-bold text-white transition-all duration-150 hover:bg-orange-700 active:scale-[0.98]"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          Raise Request
        </button>
      </div>

      {success && (
        <p
          data-testid="raise-request-success"
          className="mt-2.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700"
        >
          {success}
        </p>
      )}

      {requests.length > 0 ? (
        <div className="mt-3 space-y-2">
          {requests.slice(0, 5).map((r) => (
            <div
              key={r.id}
              data-testid={`my-request-${r.id}`}
              className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-slate-900">{r.subject}</p>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${statusPill(
                    r.status
                  )}`}
                >
                  {r.status.replace('_', ' ')}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                {r.category.replace('_', ' ')}
              </p>
              {r.replyNote && (
                <p className="mt-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px] text-emerald-900">
                  <span className="font-bold">Principal Reply:</span>{' '}
                  {r.replyNote}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs text-slate-500">
          Need help or want to submit a leave/document request? Tap Raise Request.
        </p>
      )}

      {open && (
        <div
          className="animate-backdrop-in fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          onClick={() => !submitting && setOpen(false)}
          role="dialog"
          aria-modal="true"
          data-testid="raise-request-modal"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-slate-900">
                Raise Request / Complaint
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
                aria-label="Close request modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as RequestCategory)
                  }
                  data-testid="request-category-select"
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold"
                >
                  <option value="COMPLAINT">Complaint</option>
                  <option value="LEAVE">Leave</option>
                  <option value="SUGGESTION">Suggestion</option>
                  <option value="DOCUMENT_REQUEST">Document Request</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  data-testid="request-subject-input"
                  placeholder="Brief summary..."
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  data-testid="request-description-input"
                  placeholder="Share details so the Principal can help quickly..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                />
              </div>
              {error && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {error}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="min-h-[40px] rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !subject.trim() || !description.trim()}
                  data-testid="request-submit-btn"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-orange-600 px-4 text-xs font-bold text-white transition-all duration-150 hover:bg-orange-700 active:scale-[0.98] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submitting ? 'Sending...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
