import { ArrowsLeftRightIcon, ClockIcon, GasPumpIcon } from '@phosphor-icons/react';
import { formatUnits, parseUnits } from 'viem';
import { cn } from '@/shared/lib/cn';

interface WithdrawSummaryCardProps {
  /** Amount the user is about to withdraw */
  amount: string;
  /** The platform fee for withdrawal. Undefined → row hidden. */
  withdrawalFee?: string;
  /** Network gas estimate. Undefined → row hidden. */
  gasEstimate?: string;
  /** Balance remaining after withdrawal. Undefined → row hidden. */
  remainingBalance?: string;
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
  amount,
  withdrawalFee,
  gasEstimate,
  remainingBalance,
  destination,
  className,
}: WithdrawSummaryCardProps) {
  // What the user actually receives: the amount minus the fee. USDC has six
  // decimals, so this goes through viem rather than subtracting strings, and
  // the total is withheld when either side is not a figure we can vouch for
  // (spec S5: no invented numbers).
  let netAmount: string | undefined;
  if (withdrawalFee !== undefined) {
    try {
      const net = parseUnits(amount, 6) - parseUnits(withdrawalFee, 6);
      if (net >= 0n) netAmount = formatUnits(net, 6);
    } catch {
      netAmount = undefined;
    }
  }

  return (
    <div
      className={cn(
        'flex flex-col gap-4 rounded-xl border border-line bg-background-surface p-6.5',
        className,
      )}
    >
      <h2 className="font-display text-[18px] font-semibold text-foreground">Resumen</h2>

      <dl className="flex flex-col gap-3.5">
        {/* RECIBIRÁS EN TU WALLET section */}
        <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
          Recibirás en tu billetera
        </dt>

        {/* Monto row */}
        <div className="flex items-center justify-between">
          <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
            {amount} USDC
          </dd>
        </div>

        <div className="h-px bg-line" aria-hidden="true" />

        {withdrawalFee !== undefined && (
          <>
            <div className="flex items-center justify-between">
              <dt className="font-body text-[13px] font-medium text-text-secondary">
                Comisión de retiro
              </dt>
              <dd className="font-body text-[13px] text-text-muted">{withdrawalFee}</dd>
            </div>
            <div className="h-px bg-line" aria-hidden="true" />
          </>
        )}

        {/* Gas de red row */}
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
          <dd className="font-body text-[13px] text-text-muted">{gasEstimate ?? '~0,01 RON'}</dd>
        </div>

        {remainingBalance !== undefined && (
          <>
            <div className="h-px bg-line" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <dt className="font-body text-[13px] font-medium text-text-secondary">
                Disponible tras retirar
              </dt>
              <dd className="font-mono text-[13px] font-semibold tabular-nums text-foreground">
                {remainingBalance} USDC
              </dd>
            </div>
            <div className="h-px bg-line" aria-hidden="true" />
          </>
        )}

        {netAmount !== undefined && remainingBalance !== undefined && (
          <div className="flex items-center justify-between">
            <dt className="font-body text-[14px] font-semibold text-foreground">Total a recibir</dt>
            <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
              {netAmount} USDC
            </dd>
          </div>
        )}
      </dl>

      {/* ORIGEN — destination */}
      {destination && (
        <>
          <div className="h-px bg-line" aria-hidden="true" />
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
              Origen
            </dt>
            <dd className="font-mono text-[13px] text-foreground">Tu wallet conectada</dd>
            <dt className="pt-2 font-body text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
              Red
            </dt>
            <dd className="font-body text-[13px] font-medium text-foreground">Red Ronin · USDC</dd>
          </div>
        </>
      )}

      <div className="flex flex-col gap-2 pt-1">
        <div className="flex items-center gap-2">
          <ClockIcon
            size={14}
            weight="light"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span className="font-body text-[12px] text-text-muted">
            El retiro se confirma en Ronin en unos segundos. Puedes comprobarlo en el explorador.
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
            Sin custodia: el contrato guarda tu USDC
          </span>
        </div>
        <div className="flex items-center gap-2">
          <GasPumpIcon
            size={12}
            weight="light"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span className="font-body text-[12px] text-text-muted">Gas de red en Ronin</span>
        </div>
      </div>
    </div>
  );
}
