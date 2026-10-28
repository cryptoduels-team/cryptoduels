/**
 * Empty state for the history page — shown when the user has no duels yet.
 * Contains the full page layout (header + card) because this component is
 * rendered independently by HistoryContent when duels.length === 0.
 */

import { SwordIcon } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { buttonVariants } from '@/shared/ui/button';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';

export function HistoryEmptyState() {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-16">
      {/* Page header */}
      <div className="mb-10 flex flex-col items-center gap-1.5">
        <EyebrowBadge>Tu historial</EyebrowBadge>
        <h1 className="font-display text-[32px] font-semibold tracking-[-0.05rem] text-foreground">
          Historial de duelos
        </h1>
      </div>

      {/* Double-bezel empty state card */}
      <div
        className="w-full max-w-[448px] rounded-3xl border border-border-subtle bg-background-subtle p-2"
        role="status"
        aria-label="Sin duelos todavía"
      >
        <div className="flex flex-col items-center gap-5 rounded-2xl bg-background-surface px-8 py-10 shadow-[var(--shadow-inner)]">
          {/* Icon */}
          <div
            className="flex size-[72px] items-center justify-center rounded-2xl border border-border-bright bg-background-elevated"
            aria-hidden="true"
          >
            <SwordIcon size={36} weight="light" className="text-text-muted" />
          </div>

          {/* Text */}
          <div className="flex flex-col items-center gap-2 text-center">
            <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-foreground">
              Sin duelos todavía
            </h2>
            <p className="max-w-[320px] font-body text-[14px] leading-relaxed text-text-muted">
              Tu historial de duelos aparecerá aquí después de tu primer desafío.
            </p>
          </div>

          {/* CTA */}
          <Link href="/lobby" className={buttonVariants({ size: 'lg', className: 'px-8' })}>
            Ir al lobby
          </Link>

          {/* Divider */}
          <span className="h-px w-full bg-border" aria-hidden="true" />

          {/* Deposit link */}
          <p className="flex items-center gap-1 font-body text-[13px]">
            <span className="text-text-dimmed">¿Necesitas USDC primero?</span>
            <Link
              href="/wallet"
              className="font-semibold text-accent hover:text-accent-hover transition-colors focus-visible:outline-none focus-visible:underline"
            >
              Depositar
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
