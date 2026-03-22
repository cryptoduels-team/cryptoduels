'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/shared/lib/cn';
import { truncateAddress } from '@/shared/lib/format';

interface FloatingNavProps {
  variant?: 'public' | 'authenticated';
  balance?: string;
  address?: string;
}

const NAV_LINKS = [
  { label: 'Lobby', href: '/lobby' },
  { label: 'Wallet', href: '/wallet' },
  { label: 'Historial', href: '/history' },
] as const;

export function FloatingNav({ variant = 'public', balance, address }: FloatingNavProps) {
  const pathname = usePathname();

  return (
    <nav
      className={cn(
        'mx-auto mt-6 flex w-max items-center gap-6',
        'h-[52px] rounded-full px-6',
        'border border-border bg-background-surface/80 backdrop-blur-[12px]',
      )}
      aria-label="Navegación principal"
    >
      {/* Logo */}
      <Link
        href="/"
        className="font-display text-[18px] font-bold text-foreground hover:text-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        CryptoDuels
      </Link>

      {/* Nav links */}
      <ul className="flex items-center gap-1 list-none m-0 p-0">
        {NAV_LINKS.map(({ label, href }) => {
          const isActive = pathname === href || pathname.startsWith(href + '/');
          return (
            <li key={href}>
              <Link
                href={href}
                className={cn(
                  'rounded-full px-3 py-1.5 font-display text-[14px] font-medium transition-colors',
                  isActive
                    ? 'bg-accent/10 text-accent'
                    : 'text-text-muted hover:text-foreground',
                )}
                aria-current={isActive ? 'page' : undefined}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>

      {/* Right section */}
      {variant === 'authenticated' && balance !== undefined && address !== undefined ? (
        <div className="flex items-center gap-3">
          {/* Balance pill */}
          <div className="flex items-baseline gap-1 rounded-full bg-background-elevated px-3 py-1.5">
            <span className="font-mono text-[13px] font-semibold text-foreground">{balance}</span>
            <span className="font-mono text-[11px] font-medium text-usdc">USDC</span>
          </div>

          {/* Address pill */}
          <div
            className="flex items-center gap-1.5 rounded-full bg-background-elevated px-3 py-1.5"
            aria-label={`Wallet conectada: ${address}`}
          >
            <span
              className="h-1.5 w-1.5 rounded-full bg-accent"
              aria-hidden="true"
            />
            <span className="font-mono text-[12px] font-normal text-text-secondary">
              {truncateAddress(address)}
            </span>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={cn(
            'rounded-full px-4 py-1.5',
            'font-display text-[14px] font-semibold text-white',
            'bg-accent hover:bg-accent-hover transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          )}
        >
          Conectar Wallet
        </button>
      )}
    </nav>
  );
}
