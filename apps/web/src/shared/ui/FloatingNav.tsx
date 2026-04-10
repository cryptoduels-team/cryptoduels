'use client';

import { SignOut } from '@phosphor-icons/react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/shared/lib/cn';
import { truncateAddress } from '@/shared/lib/format';
import { spring } from '@/shared/lib/motion';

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
        'pointer-events-auto mx-auto mt-6 flex w-max items-center justify-between gap-10',
        'h-[56px] rounded-full px-7',
        'border border-[var(--nav-border)] bg-[var(--nav-glass)] backdrop-blur-[16px]',
      )}
      aria-label="Navegación principal"
    >
      {/* Logo — scrolls to top if already on landing, navigates otherwise */}
      <Link
        href="/"
        className="font-display text-[18px] font-bold tracking-[-0.3px] text-foreground hover:text-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        onClick={(e) => {
          if (pathname === '/') {
            e.preventDefault();
            const start = window.scrollY;
            if (start === 0) return;
            const startTime = performance.now();
            const duration = 600;
            // Apple-style ease: slow start, smooth acceleration, soft landing
            const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
            const step = (now: number) => {
              const progress = Math.min((now - startTime) / duration, 1);
              window.scrollTo(0, start * (1 - ease(progress)));
              if (progress < 1) requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
          }
        }}
      >
        CryptoDuels
      </Link>

      {/* Nav links */}
      <ul className="flex items-center gap-1 list-none m-0 p-0">
        {NAV_LINKS.map(({ label, href }) => {
          const isActive = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href} className="relative">
              {isActive && (
                <motion.span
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
            role="status"
            className="flex items-center gap-1.5 rounded-full bg-background-elevated px-3 py-1.5"
            aria-label={`Wallet conectada: ${address}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
            <span className="font-mono text-[12px] font-normal text-text-secondary">
              {truncateAddress(address)}
            </span>
          </div>

          {/* Disconnect button */}
          {onDisconnectClick && (
            <motion.button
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
              <SignOut size={16} weight="light" />
            </motion.button>
          )}
        </div>
      ) : (
        <motion.button
          type="button"
          onClick={onConnectClick}
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          transition={spring.press}
          className={cn(
            'rounded-full h-9 px-5 py-1.5',
            'font-display text-[14px] font-semibold text-accent-foreground',
            'bg-accent hover:bg-accent-hover transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          )}
        >
          Conectar billetera
        </motion.button>
      )}
    </nav>
  );
}
