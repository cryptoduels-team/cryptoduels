'use client';

import { SignOutIcon } from '@phosphor-icons/react';
import { m } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/shared/lib/cn';
import { truncateAddress } from '@/shared/lib/format';
import { spring } from '@/shared/lib/motion';
import { smoothScrollToTop } from '@/shared/motion/smooth-scroll';

interface FloatingNavProps {
  variant?: 'public' | 'authenticated';
  balance?: string;
  address?: string;
  onConnectClick?: () => void;
  onDisconnectClick?: () => void;
}

const NAV_LINKS = [
  { label: 'Lobby', href: '/lobby' },
  { label: 'Billetera', href: '/wallet' },
  { label: 'Historial', href: '/history' },
] as const;

export function FloatingNav({
  variant = 'public',
  balance,
  address,
  onConnectClick,
  onDisconnectClick,
}: FloatingNavProps) {
  const pathname = usePathname();

  return (
    <nav
      data-slot="nav"
      className={cn(
        'pointer-events-auto mx-auto mt-6 flex w-max max-w-full items-center justify-between',
        'gap-4 sm:gap-10',
        'h-[56px] rounded-full px-4 sm:px-7',
        'border border-[var(--nav-border)] bg-[var(--nav-glass)]',
        // Below the pill's natural width it stops growing and the row scrolls,
        // instead of pushing the whole page sideways on a phone. The scrollbar
        // stays hidden: the pill is a tab bar, not a data table.
        'overflow-x-auto overflow-y-hidden',
        '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
      )}
      aria-label="Navegación principal"
    >
      <Link
        href="/"
        className="shrink-0 font-display text-[18px] font-bold tracking-[-0.3px] text-foreground hover:text-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        onClick={(e) => {
          if (pathname === '/') {
            e.preventDefault();
            smoothScrollToTop();
          }
        }}
      >
        CryptoDuels
      </Link>

      <ul className="flex shrink-0 items-center gap-1 list-none m-0 p-0">
        {NAV_LINKS.map(({ label, href }) => {
          const isActive = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href} className="relative">
              {isActive && (
                <m.span
                  layoutId="nav-indicator"
                  className="absolute inset-0 rounded-full bg-accent/10"
                  transition={spring.snappy}
                  aria-hidden="true"
                />
              )}
              <Link
                href={href}
                className={cn(
                  'relative z-10 rounded-full px-3 py-1.5 font-display text-[14px] font-medium transition-colors',
                  isActive ? 'text-accent' : 'text-text-secondary hover:text-foreground',
                )}
                aria-current={isActive ? 'page' : undefined}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>

      {variant === 'authenticated' && balance !== undefined && address !== undefined ? (
        <div className="flex shrink-0 items-center gap-3">
          <div className="flex items-baseline gap-1 rounded-full bg-background-elevated px-3 py-1.5">
            <span className="font-mono text-[13px] font-semibold text-foreground">{balance}</span>
            <span className="font-mono text-[11px] font-medium text-text-muted">USDC</span>
          </div>

          <div
            role="status"
            className="flex items-center gap-1.5 rounded-full bg-background-elevated px-3 py-1.5"
            aria-label={`Billetera conectada: ${truncateAddress(address)}`}
          >
            <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
            <span className="font-mono text-[12px] font-normal text-text-secondary">
              {truncateAddress(address)}
            </span>
          </div>

          {onDisconnectClick && (
            <m.button
              type="button"
              onClick={onDisconnectClick}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.92 }}
              transition={spring.press}
              className={cn(
                'flex items-center justify-center rounded-full p-2',
                'text-text-muted hover:text-foreground transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              )}
              aria-label="Desconectar billetera"
              title="Desconectar"
            >
              <SignOutIcon size={16} weight="light" />
            </m.button>
          )}
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-3">
          <Link
            href="/lobby"
            className="rounded-full px-3 py-1.5 font-display text-[14px] font-medium text-text-secondary hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            transitionTypes={['slide-in']}
          >
            Explorar duelos
          </Link>

          {onConnectClick ? (
            <m.button
              type="button"
              onClick={onConnectClick}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              transition={spring.press}
              className={cn(
                'rounded-full h-9 px-5 py-1.5',
                'font-display text-[14px] font-semibold text-background',
                'bg-accent hover:bg-accent-hover transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              )}
            >
              Conectar billetera
            </m.button>
          ) : (
            /* No wallet provider above this nav (landing route group, SEO):
               a connect button would be a dead no-op. Navigate to the app
               where WalletShell initializes the wallet instead. */
            <Link
              href="/lobby"
              className={cn(
                'rounded-full h-9 px-5 py-1.5 inline-flex items-center',
                'font-display text-[14px] font-semibold text-background',
                'bg-accent hover:bg-accent-hover transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              )}
            >
              Jugar ahora
            </Link>
          )}
        </div>
      )}
    </nav>
  );
}
