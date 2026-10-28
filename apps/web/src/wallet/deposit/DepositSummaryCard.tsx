import { LockIcon, ShieldCheckIcon, TagIcon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';

interface DepositSummaryCardProps {
  /** The amount the user is about to deposit */
  amount: string;
  /** The platform fee (bps or fixed). Undefined → row hidden. */
  platformFee?: string;
  /** Whether gas is sponsored by the platform */
  gasSponsored?: boolean;
  /** Network gas estimate. Undefined → row hidden. */
  gasEstimate?: string;
  /** The user's current wallet balance before deposit. Undefined → row hidden. */
  currentBalance?: string;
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
  platformFee,
  gasSponsored = false,
  gasEstimate,
  currentBalance,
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
        {/* RECIBIRÁS section — the deposit amount */}
        <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
          Recibirás
        </dt>
        <div className="flex items-center justify-between">
          <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
            {amount} USDC
          </dd>
        </div>

        <div className="h-px bg-line" aria-hidden="true" />

        {platformFee !== undefined && (
          <>
            <div className="flex items-center justify-between">
              <dt className="flex items-center gap-1.5 font-body text-[13px] font-medium text-text-secondary">
                <TagIcon size={14} weight="light" className="text-text-muted" aria-hidden="true" />
                Comisión de plataforma
              </dt>
              <dd className="font-body text-[13px] text-text-muted">{platformFee}</dd>
            </div>
            <div className="h-px bg-line" aria-hidden="true" />
          </>
        )}

        <div className="flex items-center justify-between">
          <dt className="flex items-center gap-1.5 font-body text-[13px] font-medium text-text-secondary">
            {gasSponsored ? (
              <TagIcon size={14} weight="light" className="text-text-muted" aria-hidden="true" />
            ) : (
              <span className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            Gas de red
          </dt>
          <dd className="font-body text-[13px] text-text-muted">
            {gasSponsored ? 'Patrocinado' : (gasEstimate ?? '~0,01 RON')}
          </dd>
        </div>

        {currentBalance !== undefined && (
          <>
            <div className="h-px bg-line" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <dt className="font-body text-[13px] font-medium text-text-secondary">
                Saldo actual
              </dt>
              <dd className="font-mono text-[13px] font-semibold tabular-nums text-foreground">
                {currentBalance} USDC
              </dd>
            </div>
            <div className="h-px bg-line" aria-hidden="true" />
          </>
        )}

        {platformFee !== undefined && currentBalance !== undefined && (
          <div className="flex items-center justify-between">
            <dt className="font-body text-[14px] font-semibold text-foreground">Total a pagar</dt>
            <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
              {amount} USDC
            </dd>
          </div>
        )}
      </dl>

      {destination && (
        <>
          <div className="h-px bg-line" aria-hidden="true" />
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
              Vault de CryptoDuels
            </dt>
            <dd className="font-mono text-[13px] text-foreground">{destination}</dd>
            <dt className="pt-2 font-body text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
              Red
            </dt>
            <dd className="font-body text-[13px] font-medium text-foreground">Red Ronin · USDC</dd>
          </div>
        </>
      )}

      <div className="flex flex-col gap-2 pt-1">
        <div className="flex items-center gap-2">
          <TagIcon
            size={12}
            weight="light"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span className="font-body text-[12px] text-text-muted">SIN COMISIÓN</span>
        </div>
      </div>

      <div className="flex flex-col gap-2 pt-1">
        <div className="flex items-center gap-2">
          <ShieldCheckIcon
            size={14}
            weight="light"
            className="shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span className="font-body text-[12px] text-text-muted">
            Retira cuando quieras: la función withdraw del contrato es independiente del backend.
          </span>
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
        <div className="flex items-center gap-2">
          <TagIcon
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
