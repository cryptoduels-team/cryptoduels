'use client';

import { SignOutIcon } from '@phosphor-icons/react';
import { CircleIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/shared/lib/cn';
import { truncateAddress } from '@/shared/lib/format';
import { spring } from '@/shared/lib/motion';
import { smoothScrollToTop } from '@/shared/lib/smooth-scroll';

/** Product nav links — shared across product variants. */
const PRODUCT_LINKS = [
  { label: 'Arena', href: '/lobby' },
  { label: 'Juegos', href: '/games' },
  { label: 'Historial', href: '/history' },
  { label: 'Billetera', href: '/wallet' },
] as const;

/** Landing nav links — anchor targets on the page. */
const LANDING_LINKS = [
  { label: 'Juegos', href: '#juegos' },
  { label: 'Cómo funciona', href: '#how-it-works' },
  { label: 'Transparencia', href: '#facts' },
  { label: 'FAQ', href: '#faq' },
] as const;

interface FloatingNavProps {
  variant?: 'landing' | 'public' | 'authenticated';
  balance?: string;
  address?: string;
  onConnectClick?: () => void;
  onDisconnectClick?: () => void;
}

export function FloatingNav({
  variant = 'public',
  balance,
  address,
  onConnectClick,
  onDisconnectClick,
}: FloatingNavProps) {
  const pathname = usePathname();

  const links = variant === 'landing' ? LANDING_LINKS : PRODUCT_LINKS;
  const isAuth = variant === 'authenticated';

  return (
    <nav
      data-slot="nav"
      className={cn(
        'pointer-events-auto flex w-full items-center justify-between',
        'h-16 border-b border-border bg-background-surface',
        'px-5 sm:px-16',
      )}
      aria-label="Navegación principal"
    >
      {/* Logo — orange square + CRYPTODUELS uppercase */}
      <Link
        href={variant === 'landing' ? '/' : '/'}
        className={cn(
          'flex items-center gap-2.5',
          'font-display text-[14px] font-bold tracking-tight text-foreground',
          'hover:text-accent transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        )}
        onClick={(e) => {
          if (pathname === '/') {
            e.preventDefault();
            smoothScrollToTop();
          }
        }}
      >
        <span aria-hidden="true" className="size-5 shrink-0 rounded bg-accent" />
        <span className="font-display tracking-wider uppercase text-foreground">CRYPTODUELS</span>
      </Link>

      {/* Nav links */}
      <ul className="flex items-center gap-1 list-none m-0 p-0">
        {links.map(({ label, href }) => {
          const isActive =
            variant === 'landing'
              ? // Landing links are section anchors, never a current page: the
                // design shows them in ink, not accent.
                false
              : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href} className="relative">
              {isActive && variant !== 'landing' && (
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

      {/* Right side */}
      {isAuth ? (
        <div className="flex items-center gap-2">
          {/* Balance chip with ⊙ icon */}
          <div
            className={cn(
              'flex items-center gap-1 rounded-md border border-border/50 bg-background-elevated',
              'px-2.5 py-1',
            )}
          >
            <CircleIcon size={14} weight="fill" className="text-blue-500" />
            <span className="font-mono text-[13px] font-semibold text-foreground">{balance}</span>
            <span className="font-mono text-[11px] font-medium text-text-dimmed">USDC</span>
          </div>

          {/* Depositar button */}
          <Link
            href="/wallet/deposit"
            className={cn(
              'h-8 rounded-md px-3 font-display text-[13px] font-semibold',
              'bg-accent text-background hover:bg-accent-hover transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            )}
          >
            Depositar
          </Link>

          {/* Avatar + address + disconnect */}
          <div className="flex items-center gap-2 rounded-md border border-border/50 bg-background-elevated px-2.5 py-1">
            <span className="font-mono text-[11px] font-medium text-text-dimmed">
              {address && truncateAddress(address)}
            </span>
            {onDisconnectClick && (
              <m.button
                type="button"
                onClick={onDisconnectClick}
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                transition={spring.press}
                className={cn(
                  'flex items-center justify-center rounded p-0.5',
                  'text-text-muted hover:text-foreground transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                )}
                aria-label="Desconectar billetera"
                title="Desconectar"
              >
                <SignOutIcon size={14} weight="light" />
              </m.button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          {variant === 'landing' ? (
            <>
              {/* Landing: "Iniciar sesión" + "Entrar a la arena" CTA */}
              <button
                type="button"
                onClick={onConnectClick}
                className={cn(
                  'h-8 px-3 font-display text-[13px] font-medium',
                  'text-text-secondary hover:text-foreground transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                )}
              >
                Iniciar sesión
              </button>
              <Link
                href="/lobby"
                className={cn(
                  'h-8 rounded-md px-3 font-display text-[13px] font-semibold',
                  'bg-foreground text-background hover:bg-foreground/90 transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                )}
              >
                Entrar a la arena
              </Link>
            </>
          ) : onConnectClick ? (
            <m.button
              type="button"
              onClick={onConnectClick}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              transition={spring.press}
              className={cn(
                'h-9 rounded-full px-5',
                'font-display text-[14px] font-semibold text-background',
                'bg-accent hover:bg-accent-hover transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              )}
            >
              Conectar billetera
            </m.button>
          ) : (
            <Link
              href="/lobby"
              className={cn(
                'h-9 rounded-full px-5 inline-flex items-center',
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
