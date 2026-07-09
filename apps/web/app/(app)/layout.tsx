import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '@/shared/ui/AppShell';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
