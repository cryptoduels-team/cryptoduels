'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowLeft,
  ArrowsLeftRight,
  GasPump,
  Clock,
  SpinnerGap,
} from '@phosphor-icons/react';
import { useAccount } from 'wagmi';
import { AmountInput } from '@/wallet/ui/AmountInput';
import { QuickAmountPills } from '@/wallet/ui/QuickAmountPills';
import { WITHDRAW_QUICK_AMOUNTS } from '@/wallet/data/transaction-types';
import { usePlayerBalance } from '@/wallet/hooks/usePlayerBalance';
import { useWithdrawFlow } from '@/wallet/hooks/useWithdrawFlow';
import { cn } from '@/shared/lib/cn';
import { isPositiveUSDC, compareUSDC, formatUSDCDisplay } from '@/shared/lib/usdc';
import { truncateAddress } from '@/shared/lib/format';
import { IS_MOCK_MODE } from '@/shared/lib/env';

export function WithdrawPage() {
  const { address } = useAccount();
  const { formatted: balance } = usePlayerBalance(address);
  const { step, error: withdrawError, isBusy, withdraw, reset } = useWithdrawFlow();
  const [amount, setAmount] = useState('50.00');

  // Use vault balance (on-chain read) for available amount
  const displayBalance = balance ?? '0';

  const hasAmount = amount !== '' && isPositiveUSDC(amount);
  const exceedsBalance = hasAmount && compareUSDC(amount, displayBalance) > 0;

  function handleMax() {
    setAmount(displayBalance);
  }

  // @security Withdraw flow: sends USDC from vault to connected wallet.
  // Amount validated by isPositiveUSDC and compared against on-chain vault balance.
  // Excess-balance check prevents submitting invalid withdrawal amounts.
  async function handleWithdraw() {
    if (step === 'done' || step === 'error') {
      reset();
      return;
    }
    if (IS_MOCK_MODE) return;
    await withdraw(amount);
  }

  function getButtonLabel(): string {
    if (step === 'done') return 'Retirado';
    if (step === 'error') return 'Reintentar';
    if (step === 'withdrawing') return 'Confirma en wallet...';
    if (step === 'confirming') return 'Confirmando retiro...';
    if (exceedsBalance) return 'Saldo insuficiente';
    return hasAmount ? `Retirar ${formatUSDCDisplay(amount)} USDC` : 'Retirar USDC';
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      {/* Page header */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-1.5 px-6 pb-2 pt-[108px]">
        <h1 className="font-display text-[36px] font-bold tracking-[-0.8px] text-foreground text-center">
          Retirar USDC
        </h1>
        <p className="font-body text-[15px] text-text-secondary text-center">
          Fondos enviados directamente a tu billetera
        </p>
      </div>

      {/* Spacer matching deposit step indicator height */}
      <div className="h-[64px]" aria-hidden="true" />

      {/* Card */}
      <div className="mx-auto w-full max-w-[600px] px-4 pb-16 pt-0">
        {/* Back link */}
        <Link
          href="/wallet"
          className={cn(
            'mb-4 flex items-center gap-1.5',
            'font-body text-[13px] font-medium text-text-muted',
            'transition-colors hover:text-text-secondary',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
          )}
          aria-label="Volver a billetera"
        >
          <ArrowLeft size={14} weight="light" aria-hidden="true" />
          Volver
        </Link>

        <div className="rounded-[24px] border border-border-subtle bg-background-subtle p-1.5">
          <div className="flex flex-col gap-5 rounded-[20px] bg-background-surface px-7 py-7">
            {/* Available row */}
            <div className="flex items-end justify-between">
              <div className="flex flex-col gap-0.5">
                <span className="font-body text-[10px] font-semibold uppercase tracking-[0.1em] text-text-dimmed">
                  Disponible para retirar
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-[26px] font-bold leading-none text-foreground">
                    {displayBalance}
                  </span>
                  <span className="font-mono text-[14px] font-semibold text-usdc">USDC</span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleMax}
                className={cn(
                  'rounded-full px-3.5 py-1.5',
                  'font-body text-[12px] font-semibold text-accent',
                  'bg-accent/[0.094] border border-accent/25',
                  'transition-all hover:bg-accent/[0.14] active:scale-[0.95]',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                )}
                aria-label="Seleccionar monto maximo disponible"
              >
                Max
              </button>
            </div>

            <AmountInput value={amount} onChange={setAmount} />

            <QuickAmountPills
              amounts={WITHDRAW_QUICK_AMOUNTS}
              selected={amount}
              onSelect={setAmount}
            />

            {/* Destination */}
            <div
              className={cn(
                'flex items-center gap-3 rounded-[12px] px-4 py-3.5',
                'bg-amount-input-bg border border-border-subtle',
              )}
            >
              <span className="font-body text-[12px] font-medium text-text-dimmed shrink-0">
                Para
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                  <span className="font-mono text-[13px] font-medium text-foreground/90">
                    {address ? truncateAddress(address) : '0x0000...0000'}
                  </span>
                </div>
                <span className="font-body text-[11px] text-text-dimmed">Billetera conectada</span>
              </div>
            </div>

            {/* CTA */}
            <button
              type="button"
              disabled={!hasAmount || exceedsBalance || isBusy}
              onClick={handleWithdraw}
              className={cn(
                'flex w-full items-center justify-center gap-2 rounded-full py-4',
                'font-display text-[16px] font-bold text-accent-foreground',
                'transition-all active:scale-[0.97] focus-visible:outline-none',
                'focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
                'focus-visible:ring-offset-background-surface',
                hasAmount && !exceedsBalance && !isBusy
                  ? 'bg-accent hover:bg-accent-hover'
                  : 'cursor-not-allowed bg-accent/40',
                step === 'done' && 'bg-green-600 hover:bg-green-700',
              )}
              aria-busy={isBusy}
              aria-disabled={!hasAmount || exceedsBalance || isBusy}
            >
              {isBusy && (
                <SpinnerGap
                  size={16}
                  weight="bold"
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              {getButtonLabel()}
            </button>

            {/* Error */}
            {withdrawError && (
              <p role="alert" className="text-center font-body text-[13px] text-red-400">
                {withdrawError}
              </p>
            )}

            <div className="h-px bg-border-subtle" aria-hidden="true" />

            {/* Notes */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5">
                <ArrowsLeftRight
                  size={12}
                  weight="light"
                  className="shrink-0 text-text-dimmed"
                  aria-hidden="true"
                />
                <span className="font-body text-[11px] text-text-dimmed">
                  Los retiros se procesan on-chain -- una sola transaccion
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <GasPump
                  size={12}
                  weight="light"
                  className="shrink-0 text-text-dimmed"
                  aria-hidden="true"
                />
                <span className="font-body text-[11px] text-text-dimmed">
                  Gas pagado por tu billetera en RON
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Clock
                  size={12}
                  weight="light"
                  className="shrink-0 text-text-dimmed"
                  aria-hidden="true"
                />
                <span className="font-body text-[11px] text-text-dimmed">
                  Normalmente completa en ~6 segundos
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
