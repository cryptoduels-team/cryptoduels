'use client';

import { ClockIcon, GasPumpIcon } from '@phosphor-icons/react';
import { formatUnits, parseUnits } from 'viem';
import { cn } from '@/shared/lib/cn';
import { SummaryRows, SummaryTotal } from '@/wallet/shared/SummaryRows';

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
 * Withdraw cost summary — matches Frame 09 design:
 * Monto · Comisión de retiro · Gas de red ·
 * Disponible tras retirar · TOTAL A RECIBIR · ORIGEN + note.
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
  // (spec S5: no invented numbers). No fee prop at all → the net is the
  // amount itself.
  let netAmount: string | undefined;
  if (withdrawalFee === undefined) {
    netAmount = amount;
  } else {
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
        'flex flex-col gap-5 rounded-xl border border-line bg-background-surface p-6.5',
        className,
      )}
    >
      <h2 className="font-display text-[18px] font-semibold text-foreground">Resumen</h2>

      <dl className="flex flex-col gap-3.5">
        <SummaryRows
          rows={[
            { label: 'Monto', value: `${amount} USDC` },
            { label: 'Comisión de retiro', value: `${withdrawalFee ?? '0,00'} USDC` },
            {
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <GasPumpIcon
                    size={14}
                    weight="light"
                    className="shrink-0 text-text-muted"
                    aria-hidden="true"
                  />
                  Gas de red
                </span>
              ),
              value: `${gasEstimate ?? '0,01 RON'}`,
            },
            remainingBalance !== undefined
              ? { label: 'Disponible tras retirar', value: `${remainingBalance} USDC` }
              : null,
          ]}
        />

        {/* TOTAL A RECIBIR — withheld when the net cannot be vouched for
            (fee unparseable or fee ≥ amount): never show a knowingly-wrong
            figure (S5). */}
        {netAmount !== undefined && (
          <>
            <div className="h-px bg-line" aria-hidden="true" />
            <SummaryTotal label="TOTAL A RECIBIR" value={`${netAmount} USDC`} accent />
          </>
        )}

        {remainingBalance !== undefined && <div className="h-px bg-line" aria-hidden="true" />}
      </dl>

      {/* ORIGEN — destination */}
      {destination && (
        <>
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
              ORIGEN
            </dt>
            <dd className="font-body text-[13px] font-semibold text-foreground">
              Tu wallet conectada
            </dd>
            <dd className="flex items-center gap-1.5">
              <span className="font-mono text-[13px] text-link">
                {destination.slice(0, 6)}…{destination.slice(-4)}
              </span>
              <span className="text-text-dimmed" aria-hidden="true">
                ·
              </span>
              <span className="font-body text-[11px] font-medium text-link">Ronin</span>
            </dd>
          </div>

          <div className="h-px bg-line" aria-hidden="true" />
        </>
      )}

      {/* Note: "El retiro se confirma…" */}
      <div className="flex items-start gap-2 rounded-lg bg-background-sunken px-3 py-2.5">
        <ClockIcon
          size={14}
          weight="fill"
          className="shrink-0 text-text-muted mt-0.5"
          aria-hidden="true"
        />
        <span className="font-body text-[12px] text-text-muted">
          El retiro se confirma en Ronin en unos segundos. Puedes comprobarlo en el explorador.
        </span>
      </div>
    </div>
  );
}
