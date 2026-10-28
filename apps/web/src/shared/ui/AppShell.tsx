'use client';

import type { ReactNode } from 'react';
import { MobileTabBar } from '@/shared/ui/MobileTabBar';
import { SkipLink } from '@/shared/ui/SkipLink';
import { StickyFloatingNav } from '@/shared/ui/StickyFloatingNav';

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <SkipLink />
      <StickyFloatingNav />
      {/* Bottom padding clears the fixed tab bar so the last row is reachable. */}
      <main id="main-content" data-slot="main" className="pb-[60px] md:pb-0">
        {children}
      </main>
      <MobileTabBar />
    </>
  );
}
