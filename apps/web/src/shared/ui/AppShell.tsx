'use client';

import type { ReactNode } from 'react';
import { SkipLink } from '@/shared/ui/SkipLink';
import { StickyFloatingNav } from '@/shared/ui/StickyFloatingNav';

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <SkipLink />
      <StickyFloatingNav />
      <main id="main-content" data-slot="main">
        {children}
      </main>
    </>
  );
}
