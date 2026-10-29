'use client';

import { ShieldCheckIcon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';

interface DepositSummaryCardProps {
  /** The amount the user is about to deposit */
  amount: string;
  /** The user's current wallet balance before deposit. Undefined → row hidden. */
  currentBalance?: string;
  /** The destination wallet address (displayed) */
  destination?: string;
  className?: string;
}

/**
 * Deposit cost summary — matches Frame 08 design:
 * Monto · Comisión de plataforma · Gas de red · Saldo actual ·
 * TOTAL A PAGAR · DESTINO (Vault + address · verificado) · note.
 */
export function DepositSummaryCard({
  amount,
  currentBalance,
  destination,
  className,
}: DepositSummaryCardProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-5 rounded-xl border border-line bg-background-surface p-6.5',
        className,
      )}
    >
      <h2 className="font-display text-[18px] font-semibold text-foreground">Resumen</h2>

      <dl className="flex flex-col gap-3.5">
        {/* Monto */}
        <div className="flex items-center justify-between">
          <dt className="font-body text-[13px] font-medium text-text-secondary">Monto</dt>
          <dd className="font-mono text-[13px] font-semibold tabular-nums text-foreground">
            {amount} USDC
          </dd>
        </div>

        <div className="h-px bg-line" aria-hidden="true" />

        {/* Comisión de plataforma — always visible (zero today) */}
        <div className="flex items-center justify-between">
          <dt className="font-body text-[13px] font-medium text-text-secondary">
            Comisión de plataforma
          </dt>
          <dd className="font-mono text-[13px] font-semibold tabular-nums text-foreground">
            0,00 USDC
          </dd>
        </div>

        <div className="h-px bg-line" aria-hidden="true" />

        {/* Gas de red — sponsored */}
        <div className="flex items-center justify-between">
          <dt className="font-body text-[13px] font-medium text-text-secondary">Gas de red</dt>
          <dd className="font-mono text-[13px] font-semibold tabular-nums text-foreground">
            0,01 RON
          </dd>
        </div>

        {/* Saldo actual */}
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
          </>
        )}

        <div className="h-px bg-line" aria-hidden="true" />

        {/* TOTAL A PAGAR */}
        <div className="flex items-center justify-between">
          <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
            TOTAL A PAGAR
          </dt>
          <dd className="font-mono text-[20px] font-bold text-foreground">{amount} USDC</dd>
        </div>

        {currentBalance !== undefined && <div className="h-px bg-line" aria-hidden="true" />}
      </dl>

      {/* DESTINO — Vault de CryptoDuels + address + verificado */}
      {destination && (
        <>
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
              DESTINO
            </dt>
            <dd className="font-body text-[13px] font-semibold text-foreground">
              Vault de CryptoDuels
            </dd>
            <dd className="flex items-center gap-1.5">
              <span className="font-mono text-[13px] text-link">
                {destination.slice(0, 6)}…{destination.slice(-4)}
              </span>
              <span className="text-text-dimmed" aria-hidden="true">
                ·
              </span>
              <span className="font-body text-[11px] font-medium text-win">verificado</span>
            </dd>
          </div>

          <div className="h-px bg-line" aria-hidden="true" />
        </>
      )}

      {/* Note: "Retira cuando quieras…" */}
      <div className="flex items-start gap-2 rounded-lg bg-background-sunken px-3 py-2.5">
        <ShieldCheckIcon
          size={14}
          weight="fill"
          className="shrink-0 text-text-muted mt-0.5"
          aria-hidden="true"
        />
        <span className="font-body text-[12px] text-text-muted">
          Retira cuando quieras: la función withdraw del contrato es independiente del backend.
        </span>
      </div>
    </div>
  );
}
