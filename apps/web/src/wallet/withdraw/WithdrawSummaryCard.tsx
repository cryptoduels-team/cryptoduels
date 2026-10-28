import { ArrowsLeftRightIcon, ClockIcon, GasPumpIcon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';

interface WithdrawSummaryCardProps {
  /** Available balance for withdrawal */
  balance: string;
  /** Amount the user is about to withdraw */
  amount: string;
  /** Whether gas is sponsored by the platform */
  gasSponsored?: boolean;
  /** Destination address the withdrawal is sent to */
  destination?: string;
  className?: string;
}

/**
 * Withdraw cost summary — shows destination and costs.
 *
 * Matches Frame 09 geometry: gap 16, padding 26, r-lg card.
 */
export function WithdrawSummaryCard({
  balance,
  amount,
  gasSponsored = false,
  className,
}: WithdrawSummaryCardProps) {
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
            Saldo disponible
          </dt>
          <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
            {balance} USDC
          </dd>
        </div>

        <div className="h-px bg-line" aria-hidden="true" />

        <div className="flex items-center justify-between">
          <dt className="font-body text-[13px] font-medium text-text-secondary">Monto a retirar</dt>
          <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
            {amount} USDC
          </dd>
        </div>

        <div className="flex items-center justify-between">
          <dt className="flex items-center gap-1.5 font-body text-[13px] font-medium text-text-secondary">
            <GasPumpIcon
              size={14}
              weight="light"
              className="shrink-0 text-text-muted"
              aria-hidden="true"
            />
            Gas de red
          </dt>
          <dd className="font-body text-[13px] text-text-muted">
            {gasSponsored ? 'Patrocinado' : '~0,01 RON'}
          </dd>
        </div>
      </dl>

      <div className="flex flex-col gap-2 pt-1">
        <div className="flex items-center gap-2">
          <ClockIcon
            size={14}
            weight="light"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span className="font-body text-[12px] text-text-muted">
            Normalmente completa en ~6 segundos
          </span>
        </div>
        <div className="flex items-center gap-2">
          <ArrowsLeftRightIcon
            size={14}
            weight="light"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span className="font-body text-[12px] text-text-muted">
            Los retiros se procesan on-chain: una sola transacción
          </span>
        </div>
      </div>
    </div>
  );
}
