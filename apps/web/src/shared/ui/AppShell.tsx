'use client';

import type { ReactNode } from 'react';
import { StickyFloatingNav } from '@/shared/ui/StickyFloatingNav';

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <StickyFloatingNav />
      <main data-slot="main">{children}</main>
    </>
  );
}
