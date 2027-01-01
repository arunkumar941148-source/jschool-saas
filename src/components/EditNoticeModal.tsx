'use client';

import React, { useEffect, useState } from 'react';
import { Pencil, X } from 'lucide-react';

export type NoticePriority = 'INFO' | 'IMPORTANT' | 'URGENT';
export type NoticeAudience =
  | 'ALL_SCHOOL'
  | 'SPECIFIC_CLASS'
  | 'STAFF_ONLY'
  | 'SPECIFIC_STUDENT'
  | 'SPECIFIC_PARENT';

export interface EditableNotice {
  id: string;
  title: string;
  body: string;
  priority: string;
  audience: string;
  target_class_id?: string | null;
  target_student_id?: string | null;
  target_user_id?: string | null;
}

interface EditNoticeModalProps {
  notice: EditableNotice | null;
  onClose: () => void;
  onSaved: () => void;
}

export function EditNoticeModal({
  notice,
  onClose,
  onSaved,
}: EditNoticeModalProps) {
  const [title, setTitle] = useState(notice?.title ?? '');
  const [body, setBody] = useState(notice?.body ?? '');
  const [priority, setPriority] = useState<NoticePriority>(
    (notice?.priority as NoticePriority) ?? 'INFO'
  );
  const [audience, setAudience] = useState<NoticeAudience>(
    (notice?.audience as NoticeAudience) ?? 'ALL_SCHOOL'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notice, saving, onClose]);

  if (!notice) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!notice || !title.trim() || !body.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/notices/${notice.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          priority,
          audience,
          targetClassId:
            audience === 'SPECIFIC_CLASS' ? notice.target_class_id ?? null : null,
          targetStudentId:
            audience === 'SPECIFIC_STUDENT'
              ? notice.target_student_id ?? null
              : null,
          targetUserId:
            audience === 'SPECIFIC_PARENT' ? notice.target_user_id ?? null : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to update notice');
        return;
      }
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={() => !saving && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-notice-modal-title"
      data-testid="edit-notice-modal"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <Pencil className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2
                id="edit-notice-modal-title"
                className="text-base font-extrabold text-slate-900"
              >
                Edit Notice
              </h2>
              <p className="text-[11px] text-slate-500">
                Original posting date stays unchanged; readers see an Edited badge.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close edit notice dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="edit-notice-title-input"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">
              Message
            </label>
            <textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              data-testid="edit-notice-body-input"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as NoticePriority)}
                data-testid="edit-notice-priority-select"
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-orange-500"
              >
                <option value="INFO">INFO</option>
                <option value="IMPORTANT">IMPORTANT</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                Audience
              </label>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as NoticeAudience)}
                data-testid="edit-notice-audience-select"
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-orange-500"
              >
                <option value="ALL_SCHOOL">All School</option>
                <option value="SPECIFIC_CLASS">Specific Class</option>
                <option value="STAFF_ONLY">Staff Only</option>
                <option value="SPECIFIC_STUDENT">Specific Student</option>
                <option value="SPECIFIC_PARENT">Specific Parent</option>
              </select>
            </div>
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition-all duration-150 hover:bg-slate-50 active:scale-[0.98]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim() || !body.trim()}
              data-testid="edit-notice-save-btn"
              className="min-h-[40px] rounded-xl bg-orange-600 px-4 text-xs font-bold text-white shadow-xs transition-all duration-150 hover:bg-orange-700 active:scale-[0.98] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
