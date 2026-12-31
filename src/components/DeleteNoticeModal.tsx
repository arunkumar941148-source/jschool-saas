'use client';

import React, { useEffect } from 'react';
import { Trash2, X } from 'lucide-react';

interface DeleteNoticeModalProps {
  open: boolean;
  noticeTitle?: string;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
}

export function DeleteNoticeModal({
  open,
  noticeTitle,
  onCancel,
  onConfirm,
  busy = false,
}: DeleteNoticeModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onCancel();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={() => !busy && onCancel()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-notice-modal-title"
      data-testid="delete-notice-modal"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-in w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
              <Trash2 className="h-4.5 w-4.5" />
            </span>
            <h2
              id="delete-notice-modal-title"
              className="text-base font-extrabold text-slate-900"
            >
              Delete this notice?
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close delete confirmation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-5 text-xs leading-relaxed text-slate-600">
          {noticeTitle ? (
            <>
              <span className="font-bold text-slate-900">
                &ldquo;{noticeTitle}&rdquo;
              </span>{' '}
              will be removed from all parent, student, and staff dashboards immediately.
            </>
          ) : (
            'It will be removed from all parent, student, and staff dashboards immediately.'
          )}
        </p>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            data-testid="cancel-delete-notice-btn"
            className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            data-testid="confirm-delete-notice-btn"
            className="min-h-[40px] rounded-xl bg-red-600 px-4 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {busy ? 'Deleting...' : 'Delete Notice'}
          </button>
        </div>
      </div>
    </div>
  );
}
