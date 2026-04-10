import { ArrowLeft } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { cn } from '@/shared/lib/cn';

interface MatchmakingNavProps {
  balance: string;
  hideBalance?: boolean;
}

export function MatchmakingNav({ balance, hideBalance = false }: MatchmakingNavProps) {
  return (
    <nav
      className={cn(
        'flex w-full items-center justify-between',
        'h-14 rounded-full px-6',
        'border border-[var(--nav-border)] bg-[var(--nav-glass)] backdrop-blur-[16px]',
      )}
      aria-label="Navegación matchmaking"
    >
      {/* Logo */}
      <Link
        href="/"
        className={cn(
          'flex items-center gap-2',
          'font-display text-[16px] font-bold tracking-[-0.3px] text-foreground',
          'hover:text-accent transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        )}
        aria-label="CryptoDuels — inicio"
      >
        {/* Logo mark */}
        <span
          className="flex h-7 w-7 items-center justify-center rounded-lg"
          style={{
            background: 'linear-gradient(135deg, var(--accent) 0%, var(--accent-dark) 100%)',
          }}
          aria-hidden="true"
        />
        CryptoDuels
      </Link>

      {/* Lobby link — center */}
      <Link
        href="/lobby"
        className={cn(
          'flex items-center gap-1.5 rounded-full px-4 py-2',
          'bg-background-elevated',
          'font-body text-[14px] font-medium text-text-secondary',
          'hover:text-foreground transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        )}
      >
        <ArrowLeft size={16} weight="light" aria-hidden="true" />
        Lobby
      </Link>

      {/* Balance pill */}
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
            <span className="font-mono text-[14px] font-semibold text-usdc">{balance}</span>
            <span className="font-mono text-[11px] font-medium text-usdc">USDC</span>
          </>
        )}
      </div>
    </nav>
  );
}
