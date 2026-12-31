import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';

async function RootRedirect(): Promise<React.ReactNode> {
  const user = await getSessionUser();
  if (user) {
    redirect('/dashboard');
  }
  redirect('/login');
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Redirecting...</div>}>
      <RootRedirect />
    </Suspense>
  );
}
