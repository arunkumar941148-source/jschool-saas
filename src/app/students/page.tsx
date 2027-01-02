'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { Student360Drawer } from '@/components/Student360Drawer';
import { QuickPraiseModal } from '@/components/QuickPraiseModal';
import {
  Upload,
  Download,
  Search,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Lock,
  Sparkles,
} from 'lucide-react';

interface StudentItem {
  id: string;
  admission_no: string;
  roll_no: number;
  full_name: string;
  parent_name: string;
  parent_phone: string;
  is_permanently_rusticated?: boolean;
  rusticated_from?: string | null;
  rusticated_to?: string | null;
  canView360?: boolean;
  class: { id: string; name: string; section: string };
  user?: { id: string; login_code: string; is_active: boolean } | null;
  parent_links?: Array<{
    parent: { id: string; login_code: string; full_name: string; is_active: boolean };
  }>;
}

interface ClassItem {
  id: string;
  name: string;
  section: string;
}

interface ImportCredential {
  admissionNo: string;
  studentName: string;
  studentLoginCode: string;
  studentPin: string;
  parentLoginCode: string;
  parentPin: string | null;
  linkedExistingParent: boolean;
}

interface ImportResult {
  importedCount: number;
  failedCount: number;
  queued: boolean;
  errorsCsv: string | null;
  warnings?: Array<{ admissionNo: string; message: string }>;
  credentials?: ImportCredential[];
  errors: Array<{
    rowNumber: number;
    admissionNo: string;
    studentName: string;
    reason: string;
  }>;
}

function StudentsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialClassId = searchParams.get('classId') ?? '';
  const [school, setSchool] = useState<{
    name: string;
    code: string;
    enable_ticketing?: boolean;
  } | null>(null);
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    loginCode?: string;
  } | null>(null);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [selectedClass, setSelectedClass] = useState(initialClassId);
  const [search, setSearch] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [praiseTarget, setPraiseTarget] = useState<StudentItem | null>(null);
  const [praiseToast, setPraiseToast] = useState<string | null>(null);
  const [todayStr, setTodayStr] = useState('');
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);

  const canImport = user?.role === 'ADMIN_CLERK';
  const canPraiseStudents =
    user?.role === 'SCHOOL_OWNER' ||
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'TEACHER';
  const canOpen360ForRow = (st: StudentItem) => {
    if (
      user?.role === 'SCHOOL_OWNER' ||
      user?.role === 'SUPER_ADMIN' ||
      user?.role === 'ADMIN_CLERK'
    ) {
      return true;
    }
    return user?.role === 'TEACHER' && Boolean(st.canView360);
  };

  async function loadInitial() {
    const [meRes, clsRes] = await Promise.all([
      fetch('/api/auth/me'),
      fetch('/api/classes'),
    ]);
    if (meRes.status === 401) {
      router.push('/login');
      return;
    }
    const me = await meRes.json();
    if (me.user.role === 'PARENT' || me.user.role === 'STUDENT') {
      router.push(me.homeRoute || '/login');
      return;
    }
    const cls = await clsRes.json();
    setSchool(me.school);
    setUser(me.user);
    setPendingApprovalsCount(Number(me.pendingApprovalsCount ?? 0));
    setClasses(cls.classes || []);
    setTodayStr(new Date().toISOString().slice(0, 10));
  }

  async function loadStudents(classId = selectedClass, q = search) {
    const params = new URLSearchParams();
    if (classId) params.set('classId', classId);
    if (q.trim()) params.set('search', q.trim());
    const res = await fetch(`/api/students?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setStudents(data.students || []);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      await Promise.resolve();
      if (!cancelled) {
        await Promise.all([loadInitial(), loadStudents(initialClassId, '')]);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const delay = search.trim() ? 250 : 0;
    const timer = setTimeout(() => {
      void loadStudents(selectedClass, search);
    }, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, search]);

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setImportError(null);
    setImportResult(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/students/import', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setImportError(data.error || 'Import failed');
      } else {
        setImportResult(data);
        await loadInitial();
        await loadStudents();
      }
    } catch {
      setImportError('Network error during import');
    } finally {
      setUploading(false);
    }
  }

  function downloadSampleCsv() {
    const csv =
      'Admission No,Roll No,Student Name,Class,Section,Parent Name,Parent Phone\n' +
      'GSA-CSV-001,31,Raghavendra Rao,Class 6,A,Srinivas Rao,9811122233\n' +
      'GSA-CSV-002,32,Meenakshi Rao,Class 6,A,Srinivas Rao,9811122233\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'students_sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadErrorCsv() {
    if (!importResult?.errorsCsv) return;
    const blob = new Blob([importResult.errorsCsv], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'import_errors.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadCredentialsCsv() {
    if (!importResult?.credentials?.length) return;
    const header =
      'Admission No,Student Name,Student Code,Student PIN,Parent Code,Parent PIN,Sibling Linked\n';
    const rows = importResult.credentials
      .map(
        (c) =>
          `${c.admissionNo},"${c.studentName}",${c.studentLoginCode},${c.studentPin},${c.parentLoginCode},${c.parentPin ?? 'EXISTING'},${c.linkedExistingParent ? 'YES' : 'NO'}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'issued_login_credentials.csv';
    a.click();
    URL.revokeObjectURL(url);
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
      <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            Student Directory &amp; Bulk Import
          </h1>
          <p className="text-sm text-slate-500">
            Upload CSV/Excel to onboard students with unified login codes and sibling deduplication.
          </p>
        </div>
        {canImport && (
          <button
            type="button"
            onClick={downloadSampleCsv}
            className="inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-50 active:scale-[0.98]"
          >
            <Download className="h-4 w-4" />
            Sample CSV Template
          </button>
        )}
      </div>

      {/* CSV Upload Card (Owner / Clerk / Super Admin only) */}
      {canImport && (
        <section className="mb-6 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
          <form
            onSubmit={handleImport}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              data-testid="csv-file-input"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-orange-100 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-orange-700"
            />
            <button
              type="submit"
              disabled={!file || uploading}
              data-testid="csv-upload-submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 active:scale-[0.98] disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              {uploading ? 'Importing...' : 'Upload & Import'}
            </button>
          </form>

          {importError && (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700">
              {importError}
            </div>
          )}

          {importResult && (
            <div
              data-testid="import-summary"
              className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 text-sm font-bold">
                  <span className="flex items-center gap-1.5 text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    {importResult.importedCount} Imported
                    {importResult.queued ? ' (Queued)' : ''}
                  </span>
                  <span className="flex items-center gap-1.5 text-amber-700">
                    <AlertTriangle className="h-4 w-4" />
                    {importResult.failedCount} Failed
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {importResult.credentials &&
                    importResult.credentials.length > 0 && (
                      <button
                        type="button"
                        onClick={downloadCredentialsCsv}
                        data-testid="download-credentials-csv"
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Issued PINs (One-Time)
                      </button>
                    )}

                  {importResult.errorsCsv && (
                    <button
                      type="button"
                      onClick={downloadErrorCsv}
                      data-testid="download-error-csv"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Error CSV
                    </button>
                  )}
                </div>
              </div>

              {importResult.warnings && importResult.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                  {importResult.warnings.map((w, i) => (
                    <p key={i}>
                      <strong>{w.admissionNo}:</strong> {w.message}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Filters */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by student name, admission no, or parent..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="student-search-input"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2 pl-10 pr-3.5 text-sm text-slate-900 shadow-xs outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
          />
        </div>
        <select
          value={selectedClass}
          onChange={(e) => setSelectedClass(e.target.value)}
          data-testid="student-class-filter"
          className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-xs outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} - {c.section}
            </option>
          ))}
        </select>
      </div>

      {/* Directory Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3.5">Roll</th>
                <th className="px-4 py-3.5">Adm No</th>
                <th className="px-4 py-3.5">Student</th>
                <th className="px-4 py-3.5">Class</th>
                <th className="px-4 py-3.5">Parent</th>
                <th className="px-4 py-3.5 text-right">Login Codes</th>
                <th className="px-4 py-3.5 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.map((st) => {
                const parentCode = st.parent_links?.[0]?.parent.login_code;
                const rowCan360 = canOpen360ForRow(st);
                const fromStr = st.rusticated_from?.slice(0, 10);
                const toStr = st.rusticated_to?.slice(0, 10);
                const isTempRust =
                  !st.is_permanently_rusticated &&
                  Boolean(
                    todayStr &&
                      fromStr &&
                      toStr &&
                      todayStr >= fromStr &&
                      todayStr <= toStr
                  );
                return (
                  <tr
                    key={st.id}
                    data-testid={`student-row-${st.admission_no}`}
                    onClick={() => rowCan360 && setSelectedStudentId(st.id)}
                    className={`transition hover:bg-slate-50/80 ${
                      rowCan360 ? 'cursor-pointer hover:bg-orange-50/40' : ''
                    }`}
                  >
                    <td className="px-4 py-3 font-semibold text-slate-700">
                      {st.roll_no}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {st.admission_no}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900">
                          {st.full_name}
                        </span>
                        {st.is_permanently_rusticated && (
                          <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                            Rusticated
                          </span>
                        )}
                        {isTempRust && (
                          <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                            Suspended
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-600">
                      {st.class.name}-{st.class.section}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div className="font-medium text-slate-800">
                        {st.parent_name}
                      </div>
                      <div className="text-xs text-slate-400">
                        {rowCan360 ? st.parent_phone : 'Homeroom only'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-col items-end gap-1">
                        {st.user?.login_code && (
                          <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700">
                            S: {st.user.login_code}
                          </span>
                        )}
                        {parentCode && (
                          <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-700">
                            P: {parentCode}
                          </span>
                        )}
                        {!st.user?.login_code && !parentCode && (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {canPraiseStudents && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPraiseTarget(st);
                            }}
                            data-testid={`praise-student-btn-${st.admission_no}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            Praise
                          </button>
                        )}
                        {rowCan360 ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedStudentId(st.id);
                            }}
                            data-testid={`view-360-btn-${st.admission_no}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View 360°
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">
                            <Lock className="h-3 w-3" />
                            Subject Only
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {students.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-sm font-medium text-slate-400"
                  >
                    No students found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {praiseToast && (
        <div
          data-testid="student-praise-toast"
          className="animate-toast-in fixed right-4 top-20 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {praiseToast}
        </div>
      )}

      <Student360Drawer
        key={selectedStudentId ?? 'closed'}
        studentId={selectedStudentId}
        userRole={user?.role}
        onClose={() => setSelectedStudentId(null)}
        onSelectStudent={(id) => setSelectedStudentId(id)}
        onUpdated={() => void loadStudents(selectedClass, search)}
      />

      {praiseTarget && (
        <QuickPraiseModal
          open={Boolean(praiseTarget)}
          allowedRecipientTypes={user?.role === 'TEACHER' ? ['STUDENT'] : undefined}
          initialRecipient={{
            type: 'STUDENT',
            id: praiseTarget.id,
            name: praiseTarget.full_name,
            subtitle: `${praiseTarget.class.name}-${praiseTarget.class.section} · Roll ${String(
              praiseTarget.roll_no
            ).padStart(2, '0')}`,
          }}
          onClose={() => setPraiseTarget(null)}
          onSent={(name) => {
            setPraiseToast(`Praise sent to ${name}!`);
            setTimeout(() => setPraiseToast(null), 3200);
          }}
        />
      )}
    </AppShell>
  );
}

export default function StudentsPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="p-8 text-center text-sm text-slate-500">
            Loading students...
          </div>
        </AppShell>
      }
    >
      <StudentsContent />
    </Suspense>
  );
}
