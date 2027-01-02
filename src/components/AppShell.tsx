'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogoutConfirmModal } from '@/components/LogoutConfirmModal';
import {
  LayoutDashboard,
  Users,
  CheckSquare,
  FileSpreadsheet,
  LogOut,
  GraduationCap,
  ClipboardList,
  BookOpen,
  UserCheck,
  Megaphone,
  Settings,
  Inbox,
} from 'lucide-react';

interface AppShellProps {
  schoolName?: string;
  schoolCode?: string;
  userName?: string;
  userRole?: string;
  userLoginCode?: string;
  enableTicketing?: boolean;
  pendingApprovalsCount?: number;
  children: React.ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

function getNavItemsForRole(
  role?: string,
  pendingApprovalsCount = 0
): NavItem[] {
  switch (role) {
    case 'ADMIN_CLERK':
      return [
        { href: '/clerk', label: 'Clerk Desk', icon: ClipboardList },
        { href: '/students', label: 'Students', icon: Users },
        { href: '/marks', label: 'Marks & PDF', icon: FileSpreadsheet },
        { href: '/attendance', label: 'Attendance', icon: CheckSquare },
      ];
    case 'TEACHER':
      return [
        { href: '/teacher', label: 'Home', icon: LayoutDashboard },
        { href: '/attendance', label: 'Attendance', icon: CheckSquare },
        { href: '/marks', label: 'Marks', icon: FileSpreadsheet },
        { href: '/sections', label: 'Sections', icon: BookOpen },
        { href: '/students', label: 'Students', icon: Users },
      ];
    case 'PARENT':
      return [{ href: '/parent', label: 'Children', icon: BookOpen }];
    case 'STUDENT':
      return [{ href: '/student', label: 'My Portal', icon: BookOpen }];
    default:
      return [
        { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
        { href: '/staff', label: 'Staff', icon: UserCheck },
        { href: '/students', label: 'Students', icon: Users },
        { href: '/notices', label: 'Notices', icon: Megaphone },
        {
          href: '/requests',
          label: 'Requests',
          icon: Inbox,
          badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
        },
        { href: '/settings', label: 'Settings', icon: Settings },
      ];
  }
}

function getHomeHref(role?: string): string {
  switch (role) {
    case 'ADMIN_CLERK':
      return '/clerk';
    case 'TEACHER':
      return '/teacher';
    case 'PARENT':
      return '/parent';
    case 'STUDENT':
      return '/student';
    default:
      return '/dashboard';
  }
}

export function AppShell({
  schoolName = 'School SaaS',
  schoolCode,
  userName,
  userRole,
  userLoginCode,
  pendingApprovalsCount = 0,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const navItems = getNavItemsForRole(userRole, pendingApprovalsCount);
  const homeHref = getHomeHref(userRole);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogoutConfirm() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      // Full reload clears Next.js 16 cached client state between role sessions
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/login');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-24 md:pb-10">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 shadow-[0_1px_3px_0_rgba(15,23,42,0.04)] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:py-3">
          <Link
            href={homeHref}
            className="flex min-h-[44px] items-center gap-2.5 rounded-xl pr-1 transition active:opacity-80"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-extrabold tracking-tight text-slate-900 sm:text-base">
                  {schoolName}
                </span>
                {schoolCode && (
                  <span className="shrink-0 rounded-md bg-orange-50 px-1.5 py-0.5 text-[11px] font-bold text-orange-700 ring-1 ring-inset ring-orange-200/70">
                    {schoolCode}
                  </span>
                )}
              </div>
              {userName && (
                <p className="truncate text-xs font-medium text-slate-500">
                  {userName} • {userRole?.replace('_', ' ')}
                  {userLoginCode ? ` (${userLoginCode})` : ''}
                </p>
              )}
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                    active
                      ? 'bg-orange-50 text-orange-700 shadow-xs ring-1 ring-inset ring-orange-200/60'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      data-testid="requests-nav-badge"
                      className="ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-teal-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white"
                    >
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <button
            onClick={() => setConfirmLogoutOpen(true)}
            data-testid="logout-btn"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 active:scale-[0.98] sm:min-h-[38px]"
          >
            <LogOut className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-5 sm:py-6">{children}</main>

      {/* Mobile Bottom Nav (LPU Touch style) */}
      {navItems.length > 1 && (
        <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_12px_-4px_rgba(15,23,42,0.06)] backdrop-blur-md md:hidden">
          <div
            className="grid px-1"
            style={{
              gridTemplateColumns: `repeat(${Math.min(navItems.length, 6)}, minmax(0, 1fr))`,
            }}
          >
            {navItems.slice(0, 6).map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition active:scale-95 ${
                    active ? 'text-orange-600' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <span
                    className={`relative flex h-7 w-12 items-center justify-center rounded-full transition ${
                      active ? 'bg-orange-50 text-orange-600' : ''
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5" />
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="absolute right-1.5 top-0 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-teal-600 px-1 text-[9px] font-bold text-white">
                        {item.badge > 9 ? '9+' : item.badge}
                      </span>
                    )}
                  </span>
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      <LogoutConfirmModal
        open={confirmLogoutOpen}
        busy={loggingOut}
        onCancel={() => setConfirmLogoutOpen(false)}
        onConfirm={() => void handleLogoutConfirm()}
      />
    </div>
  );
}
