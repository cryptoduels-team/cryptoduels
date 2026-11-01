import type { Icon } from '@phosphor-icons/react';
import { ShuffleIcon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';

interface ContextPillProps {
  gameName?: string;
  GameIcon?: Icon;
  entryAmount: string;
  tierLabel: string;
  className?: string;
}

export function ContextPill({
  gameName,
  GameIcon,
  entryAmount,
  tierLabel,
  className,
}: ContextPillProps) {
  const displayName = gameName ?? 'Juego aleatorio';
  const DisplayIcon = GameIcon ?? ShuffleIcon;

  return (
    <section
      className={cn(
        'flex h-12 w-max items-center gap-5 rounded-[24px] px-6',
        'border border-[var(--border)] bg-background-surface',
        className,
      )}
      aria-label={`Contexto del duelo: ${displayName}, entrada ${entryAmount} USDC, ${tierLabel}`}
    >
      {/* Game section */}
      <div className="flex items-center gap-2">
        <DisplayIcon size={18} weight="light" className="text-accent" aria-hidden="true" />
        <span className="font-display text-[14px] font-semibold text-text-secondary">
          {displayName}
        </span>
      </div>

      {/* Divider */}
      <div className="h-5 w-px bg-border" aria-hidden="true" />

      {/* Entry section */}
      <div className="flex items-baseline gap-1.5">
        <span className="font-mono text-[14px] font-semibold text-foreground">{entryAmount}</span>
        <span className="font-mono text-[11px] font-medium text-text-muted">USDC</span>
        <span className="font-body text-[13px] font-normal text-text-muted">entrada</span>
      </div>

      {/* Divider */}
      <div className="h-5 w-px bg-border" aria-hidden="true" />

      {/* Tier badge */}
      <span
        className={cn(
          'rounded-full px-2.5 py-1',
          'font-body text-[12px] font-semibold text-accent',
          'border border-accent-border-subtle bg-accent-bg-subtle',
        )}
      >
        {tierLabel}
      </span>
    </section>
  );
}
