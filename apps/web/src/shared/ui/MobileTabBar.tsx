'use client';

import {
  ClockCounterClockwiseIcon,
  GameControllerIcon,
  SwordIcon,
  WalletIcon,
} from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Mobile bottom tab bar.
 *
 * Geometry and colour come straight from the master design (frames 18/19):
 * 60 px tall with 8/18 padding, a 1 px top border in `--line`, four equal
 * columns each stacking an 18 px icon over its label, active tab in the accent
 * and the rest in `$text-muted`.
 *
 * The four destinations are the ones the design names: Arena, Juegos,
 * Historial, Billetera. Practice is deliberately absent - it is a secondary
 * entry from the Arena, not a primary destination.
 *
 * One deliberate deviation: the design's label is 8 px, which is unreadable on
 * a real 390 px phone. 10 px is the floor this ships with; the structure,
 * spacing and colours are exact.
 */
const TABS = [
  { label: 'Arena', href: '/lobby', Icon: SwordIcon },
  { label: 'Juegos', href: '/games', Icon: GameControllerIcon },
  { label: 'Historial', href: '/history', Icon: ClockCounterClockwiseIcon },
  { label: 'Billetera', href: '/wallet', Icon: WalletIcon },
] as const;

export function MobileTabBar() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-40 flex h-[60px] items-stretch justify-between border-t border-border bg-background px-[18px] py-2 md:hidden"
      data-slot="mobile-tab-bar"
    >
      {TABS.map(({ label, href, Icon }) => {
        const isActive = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={isActive ? 'page' : undefined}
            // min-h-11 keeps the touch target at 44 px even though the visual
            // column is shorter than that.
            className={`flex min-h-11 flex-1 flex-col items-center justify-center gap-1 transition-colors ${
              isActive ? 'text-accent' : 'text-text-muted hover:text-text-secondary'
            }`}
          >
            <Icon size={18} aria-hidden="true" />
            <span className="font-body text-[10px] font-normal leading-none">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
