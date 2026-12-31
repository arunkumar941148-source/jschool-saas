'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  GraduationCap,
  Lock,
  UserRound,
  ArrowRight,
  Eye,
  EyeOff,
} from 'lucide-react';

const DEMO_CODES = [
  { label: 'Owner', code: 'GSAO01', secret: 'Demo@1234' },
  { label: 'Clerk', code: 'GSAC01', secret: 'Demo@1234' },
  { label: 'Teacher', code: 'GSAT01', secret: 'Demo@1234' },
  { label: 'Parent', code: 'GSAP01', secret: '123456' },
  { label: 'Student', code: 'GSAS01', secret: '123456' },
];

export default function LoginPage() {
  const router = useRouter();
  const [loginCode, setLoginCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const normalizedCode = loginCode.trim().toUpperCase();
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginCode: normalizedCode, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Login failed');
        setLoading(false);
        return;
      }
      router.push(data.redirectTo || '/');
    } catch {
      setError('Network error. Please try again.');
      setLoading(false);
    }
  }

  function fillDemo(code: string, secret: string) {
    setLoginCode(code);
    setPassword(secret);
    setError(null);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-orange-50 via-white to-slate-100 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_-6px_rgba(15,23,42,0.08)] sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-md">
            <GraduationCap className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            JSchool SaaS Portal
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            One unified sign-in for all school roles
          </p>
        </div>

        {error && (
          <div
            data-testid="login-error"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-code-input"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600"
            >
              User ID
            </label>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
              <input
                id="login-code-input"
                type="text"
                autoComplete="username"
                required
                value={loginCode}
                onChange={(e) => setLoginCode(e.target.value)}
                data-testid="login-code-input"
                placeholder="e.g., GSAT01"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm font-semibold uppercase tracking-wide text-slate-900 outline-none transition placeholder:font-normal placeholder:normal-case placeholder:tracking-normal focus:border-orange-500 focus:ring-2 focus:ring-orange-200"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="login-password-input"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600"
            >
              PIN / Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
              <input
                id="login-password-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                data-testid="login-password-input"
                placeholder="Enter your PIN or password"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-11 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-200"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 transition hover:text-slate-600"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            data-testid="login-submit"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-orange-600 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 active:scale-[0.99] disabled:opacity-60"
          >
            {loading ? 'Signing in...' : 'Sign In'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        {/* Mandatory Code Pattern Legend */}
        <div
          data-testid="login-code-legend"
          className="mt-5 rounded-xl border border-orange-100 bg-orange-50/70 px-4 py-3 text-xs leading-relaxed text-slate-700"
        >
          <p className="font-bold text-slate-900">
            ID Format:{' '}
            <span className="font-mono text-orange-700">[School Code]</span> +{' '}
            <span className="font-mono text-orange-700">[Role]</span> +{' '}
            <span className="font-mono text-orange-700">[Number]</span>
          </p>
          <p className="mt-1">
            Example:{' '}
            <span className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-slate-900 ring-1 ring-slate-200">
              GSA
            </span>{' '}
            <span className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-orange-700 ring-1 ring-orange-200">
              T
            </span>{' '}
            <span className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-slate-900 ring-1 ring-slate-200">
              01
            </span>{' '}
            &rarr; Gyan Sthali Academy &middot; Teacher &middot; ID 01
          </p>
          <p className="mt-1.5 text-[11px] text-slate-600">
            <em>
              Role Codes: <strong>O</strong> Owner &middot; <strong>C</strong>{' '}
              Clerk &middot; <strong>T</strong> Teacher &middot;{' '}
              <strong>P</strong> Parent &middot; <strong>S</strong> Student
            </em>
          </p>
        </div>

        {/* Demo Quick Fill */}
        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Demo Accounts (GSA)
          </p>
          <div className="grid grid-cols-5 gap-1.5">
            {DEMO_CODES.map((d) => (
              <button
                key={d.code}
                type="button"
                onClick={() => fillDemo(d.code, d.secret)}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-slate-50 px-1 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-orange-50 hover:text-orange-700"
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
