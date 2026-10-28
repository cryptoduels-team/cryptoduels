import { LockIcon, ShieldCheckIcon, TagIcon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';

interface DepositSummaryCardProps {
  /** The amount the user is about to deposit */
  amount: string;
  /** Whether gas is sponsored by the platform */
  gasSponsored?: boolean;
  /** The destination wallet address (displayed) */
  destination?: string;
  className?: string;
}

/**
 * Deposit cost summary — shows what happens to the money.
 *
 * Matches Frame 08 geometry: gap 16, padding 26, r-lg card.
 */
export function DepositSummaryCard({
  amount,
  gasSponsored = false,
  destination,
  className,
}: DepositSummaryCardProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 rounded-xl border border-line bg-background-surface p-6.5',
        className,
      )}
    >
      <h2 className="font-display text-[18px] font-semibold text-foreground">Resumen</h2>

      <dl className="flex flex-col gap-3.5">
        <div className="flex items-center justify-between">
          <dt className="font-body text-[13px] font-medium text-text-secondary">
            Cantidad a depositar
          </dt>
          <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
            {amount} USDC
          </dd>
        </div>

        <div className="h-px bg-line" aria-hidden="true" />

        <div className="flex items-center justify-between">
          <dt className="flex items-center gap-1.5 font-body text-[13px] font-medium text-text-secondary">
            {gasSponsored ? (
              <TagIcon size={14} weight="light" className="text-text-muted" aria-hidden="true" />
            ) : (
              <span className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            {gasSponsored ? 'Gas patrocinado' : 'Gas de red'}
          </dt>
          <dd className="font-body text-[13px] text-text-muted">
            {gasSponsored ? 'Gratis' : '~0,01 RON'}
          </dd>
        </div>

        {destination && (
          <>
            <div className="h-px bg-line" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
                Destino
              </dt>
              <dd className="font-mono text-[13px] text-foreground">{destination}</dd>
            </div>
          </>
        )}
      </dl>

      <div className="flex flex-col gap-2 pt-1">
        <div className="flex items-center gap-2">
          <ShieldCheckIcon
            size={14}
            weight="light"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span className="font-body text-[12px] text-text-muted">Sin comisión de depósito</span>
        </div>
        <div className="flex items-center gap-2">
          <LockIcon
            size={12}
            weight="light"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span className="font-body text-[12px] text-text-muted">
            Sin custodia: el contrato guarda tu USDC
          </span>
        </div>
      </div>
    </div>
  );
}
