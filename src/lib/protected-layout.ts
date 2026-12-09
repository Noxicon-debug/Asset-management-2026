import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';

export function protectedLayout(pathname: string) {
  return async function ProtectedLayout({ children }: { children: ReactNode }) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) {
      redirect('/login?' + new URLSearchParams({ next: pathname }));
    }
    return children;
  };
}
