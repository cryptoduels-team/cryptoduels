'use client';

import { cn } from '@/shared/lib/cn';
import { DoubleBezelCard } from '@/shared/ui/DoubleBezelCard';

interface BalanceCardProps {
  balance: string;
  available: string;
  /** Unwired sources: the tiles render only when a real value exists
   *  (S5 — a zero tile next to a real total reads as misinformation). */
  escrow?: string;
  withdrawal?: string;
  className?: string;
}

/**
 * Main balance card — shows total balance with internal breakdown tiles.
 *
 * Matches Frame 07: large total, ≈USD equivalent, on-chain badge, and the
 * DISPONIBLE tile. The EN JUEGO (ESCROW) / EN RETIRO tiles render only
 * when the caller passes a real source; with none wired they are omitted
 * rather than shown as zeros. Action buttons live in the header
 * (WalletOverviewInner), not inside this card.
 */
export function BalanceCard({
  balance,
  available,
  escrow,
  withdrawal,
  className,
}: BalanceCardProps) {
  return (
    <DoubleBezelCard outerClassName={cn('rounded-2xl', className)}>
      <div className="flex flex-col gap-4 px-2 py-1">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
              SALDO TOTAL
            </span>
            {/* Frame 07: the read comes from the contract, so the claim is free and true. */}
            <span className="rounded-[3px] border border-success/30 bg-success/10 px-1.5 py-px font-mono text-[8.5px] tracking-[0.06em] text-success">
              VERIFICADO ON-CHAIN
            </span>
          </div>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-[56px] font-bold leading-none tracking-[-0.06em] text-foreground">
              {balance}
            </span>
            <span className="font-mono text-[20px] font-semibold text-usdc">USDC</span>
          </div>
          <span className="font-body text-[13px] text-text-dimmed">≈ ${balance} USD</span>
        </div>

        {/* Breakdown tiles — DISPONIBLE always; the others only with a source */}
        <div className="flex gap-3">
          <div className="flex-1 rounded-lg border border-line bg-background-sunken px-3 py-2.5">
            <span className="font-body text-[9px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
              DISPONIBLE
            </span>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span className="font-mono text-[16px] font-semibold text-foreground">
                {available}
              </span>
              <span className="font-mono text-[11px] font-medium text-text-muted">USDC</span>
            </div>
          </div>

          {/* EN JUEGO (ESCROW) — renders only with a real source */}
          {escrow !== undefined && (
            <div className="flex-1 rounded-lg border border-line bg-background-sunken px-3 py-2.5">
              <span className="font-body text-[9px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
                EN JUEGO (ESCROW)
              </span>
              <div className="mt-0.5 flex items-baseline gap-1">
                <span className="font-mono text-[16px] font-semibold text-warning">{escrow}</span>
                <span className="font-mono text-[11px] font-medium text-text-muted">USDC</span>
              </div>
            </div>
          )}

          {/* EN RETIRO — renders only with a real source */}
          {withdrawal !== undefined && (
            <div className="flex-1 rounded-lg border border-line bg-background-sunken px-3 py-2.5">
              <span className="font-body text-[9px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
                EN RETIRO
              </span>
              <div className="mt-0.5 flex items-baseline gap-1">
                <span className="font-mono text-[16px] font-semibold text-text-dimmed">
                  {withdrawal}
                </span>
                <span className="font-mono text-[11px] font-medium text-text-muted">USDC</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </DoubleBezelCard>
  );
}
