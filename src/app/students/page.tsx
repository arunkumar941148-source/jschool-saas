'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import {
  Upload,
  Download,
  Search,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface StudentItem {
  id: string;
  admission_no: string;
  roll_no: number;
  full_name: string;
  parent_name: string;
  parent_phone: string;
  share_token: string;
  class: { id: string; name: string; section: string };
}

interface ClassItem {
  id: string;
  name: string;
  section: string;
}

interface ImportResult {
  importedCount: number;
  failedCount: number;
  queued: boolean;
  errorsCsv: string | null;
  errors: Array<{
    rowNumber: number;
    admissionNo: string;
    studentName: string;
    reason: string;
  }>;
}

export default function StudentsPage() {
  const router = useRouter();
  const [school, setSchool] = useState<{ name: string; code: string } | null>(null);
  const [user, setUser] = useState<{ fullName: string; role: string } | null>(null);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [search, setSearch] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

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
    const cls = await clsRes.json();
    setSchool(me.school);
    setUser(me.user);
    setClasses(cls.classes || []);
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
    loadInitial();
    loadStudents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadStudents(selectedClass, search);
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
      'DEMO-CSV-001,31,Raghavendra Rao,Class 6,A,Srinivas Rao,9811122233\n' +
      'DEMO-CSV-002,32,Meenakshi Iyer,Class 6,A,Sundar Iyer,9811122244\n';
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

  return (
    <AppShell
      schoolName={school?.name}
      schoolCode={school?.code}
      userName={user?.fullName}
      userRole={user?.role}
    >
      <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            Student Directory & Bulk Import
          </h1>
          <p className="text-sm text-slate-500">
            Upload CSV/Excel to onboard students and generate Parent Web-Links
          </p>
        </div>
        <button
          type="button"
          onClick={downloadSampleCsv}
          className="inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-50 active:scale-[0.98]"
        >
          <Download className="h-4 w-4" />
          Sample CSV Template
        </button>
      </div>

      {/* CSV Upload Card */}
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
            className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4"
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

              {importResult.errorsCsv && (
                <button
                  type="button"
                  onClick={downloadErrorCsv}
                  data-testid="download-error-csv"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Error CSV
                </button>
              )}
            </div>
          </div>
        )}
      </section>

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
                <th className="px-4 py-3.5 text-right">Parent Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.map((st) => (
                <tr key={st.id} className="transition hover:bg-slate-50/80">
                  <td className="px-4 py-3 font-semibold text-slate-700">
                    {st.roll_no}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">
                    {st.admission_no}
                  </td>
                  <td className="px-4 py-3 font-bold text-slate-900">
                    {st.full_name}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-600">
                    {st.class.name}-{st.class.section}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <div className="font-medium text-slate-800">
                      {st.parent_name}
                    </div>
                    <div className="text-xs text-slate-400">
                      {st.parent_phone}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/p/${st.share_token}`}
                      target="_blank"
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-700 transition hover:bg-orange-100"
                    >
                      Open
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
              {students.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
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
    </AppShell>
  );
}
