import Link from 'next/link';
import { cn } from '@/shared/lib/cn';

interface DuelNavProps {
  balance: string;
  /** Hide balance during duel resolution/animation to avoid spoiling the outcome. */
  hideBalance?: boolean;
}

export function DuelNav({ balance, hideBalance = false }: DuelNavProps) {
  return (
    <nav
      className={cn(
        'flex w-full items-center justify-between',
        'h-[52px] rounded-full px-6',
        'border border-[var(--nav-border)] bg-[var(--nav-glass)] backdrop-blur-[12px]',
      )}
      aria-label="Navegación duelo"
    >
      {/* Logo */}
      <Link
        href="/"
        className={cn(
          'flex items-center gap-2',
          'font-display text-[18px] font-bold text-foreground',
          'hover:text-accent transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        )}
        aria-label="CryptoDuels — inicio"
      >
        <span
          className="flex h-7 w-7 items-center justify-center rounded-lg"
          style={{
            background: 'linear-gradient(135deg, var(--accent) 0%, var(--accent-dark) 100%)',
          }}
          aria-hidden="true"
        />
        CryptoDuels
      </Link>

      {/* Spacer */}
      <div className="flex-1" aria-hidden="true" />

      {/* Balance pill — hidden during resolving/animating to avoid spoiling the outcome */}
      <div
        role="status"
        className={cn(
          'flex items-baseline gap-1.5 rounded-full px-4 py-2',
          'border border-[var(--nav-border)] bg-[var(--nav-glass)]',
        )}
        aria-label={hideBalance ? 'Balance oculto durante el duelo' : `Balance: ${balance} USDC`}
      >
        {hideBalance ? (
          <span className="font-body text-[12px] font-medium text-text-muted">En juego...</span>
        ) : (
          <>
            <span className="font-body text-[12px] font-medium text-text-muted">Balance</span>
            <span className="font-mono text-[13px] font-semibold text-usdc">{balance}</span>
            <span className="font-mono text-[11px] font-medium text-usdc">USDC</span>
          </>
        )}
      </div>
    </nav>
  );
}
