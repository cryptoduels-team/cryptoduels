'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowLeft, ShieldCheck, Lock, SpinnerGap } from '@phosphor-icons/react';
import { useAccount } from 'wagmi';
import { formatUnits } from 'viem';
import { StepIndicator } from '@/wallet/deposit/StepIndicator';
import { AmountInput } from '@/wallet/ui/AmountInput';
import { QuickAmountPills } from '@/wallet/ui/QuickAmountPills';
import { DEPOSIT_QUICK_AMOUNTS } from '@/wallet/data/transaction-types';
import { useDepositFlow, type DepositStep } from '@/wallet/hooks/useDepositFlow';
import { cn } from '@/shared/lib/cn';
import { isPositiveUSDC, formatUSDCDisplay } from '@/shared/lib/usdc';
import { USDC_DECIMALS } from '@/contracts/addresses';
import { IS_MOCK_MODE } from '@/shared/lib/env';

const STEP_LABELS: Record<DepositStep, string> = {
  idle: 'Aprobar USDC',
  checking: 'Verificando...',
  approving: 'Confirma en wallet...',
  'approve-confirming': 'Confirmando aprobacion...',
  depositing: 'Confirma deposito...',
  'deposit-confirming': 'Confirmando deposito...',
  done: 'Depositado',
  error: 'Reintentar',
};

export function DepositPage() {
  const [amount, setAmount] = useState('50.00');
  const { address } = useAccount();
  const depositFlow = useDepositFlow();
  const { step, error: depositError, isBusy, deposit, reset, usdcBalance } = depositFlow;

  const hasAmount = amount !== '' && isPositiveUSDC(amount);
  const isApproveStep = step === 'approving' || step === 'approve-confirming';
  const isDepositStep = step === 'depositing' || step === 'deposit-confirming';

  // Determine visual step for StepIndicator
  const visualStep: 1 | 2 = isDepositStep || step === 'done' ? 2 : 1;

  // Display wallet USDC balance
  const walletBalanceDisplay =
    usdcBalance !== undefined ? `${formatUnits(usdcBalance, USDC_DECIMALS)} USDC` : '--';

  // @security Deposit flow: exact USDC approval (never unlimited) followed by
  // vault deposit. Amount validated by isPositiveUSDC before enabling the button.
  // useDepositFlow handles the 2-step approve+deposit on-chain sequence.
  async function handleDeposit() {
    if (step === 'done' || step === 'error') {
      reset();
      return;
    }
    if (IS_MOCK_MODE) return;
    await deposit(amount);
  }

  function getButtonLabel(): string {
    if (step === 'done') return 'Depositado';
    if (step === 'error') return 'Reintentar';
    if (isBusy) return STEP_LABELS[step];
    return hasAmount ? `Aprobar ${formatUSDCDisplay(amount)} USDC` : 'Aprobar USDC';
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      {/* Page header */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-1.5 px-6 pb-2 pt-[108px]">
        <h1 className="font-display text-[36px] font-bold tracking-[-0.8px] text-foreground text-center">
          Depositar USDC
        </h1>
        <p className="font-body text-[15px] text-text-secondary text-center">
          Dos pasos: aprueba y luego deposita
        </p>
      </div>

      {/* Step indicator */}
      <div className="flex justify-center px-6 py-4">
        <StepIndicator currentStep={visualStep} />
      </div>

      {/* Card */}
      <div className="mx-auto w-full max-w-[600px] px-4 pb-16 pt-4">
        {/* Back link */}
        <Link
          href="/wallet"
          className={cn(
            'mb-4 flex items-center gap-1.5',
            'font-body text-[13px] font-medium text-text-muted',
            'transition-colors hover:text-text-secondary',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
          )}
          aria-label="Volver a wallet"
        >
          <ArrowLeft size={14} weight="light" aria-hidden="true" />
          Volver
        </Link>

        <div className="rounded-[24px] border border-border-subtle bg-background-subtle p-1.5">
          <div className="flex flex-col gap-5 rounded-[20px] bg-background-surface px-7 py-7">
            <AmountInput
              value={amount}
              onChange={setAmount}
              label="Cantidad"
              sublabel={`Balance wallet: ${walletBalanceDisplay}`}
            />

            <QuickAmountPills
              amounts={DEPOSIT_QUICK_AMOUNTS}
              selected={amount}
              onSelect={setAmount}
            />

            {/* 2-step progress (only visible during transaction) */}
            {isBusy && (
              <div className="flex items-center gap-3 text-sm" role="status">
                <StepBadge
                  active={isApproveStep}
                  done={isDepositStep || step === 'done'}
                  label="1. Aprobar"
                />
                <span className="text-xs text-text-dimmed" aria-hidden="true">
                  -
                </span>
                <StepBadge active={isDepositStep} done={step === 'done'} label="2. Depositar" />
              </div>
            )}

            {/* Fee info */}
            <div className="flex items-center gap-2">
              <ShieldCheck
                size={14}
                weight="light"
                className="shrink-0 text-accent"
                aria-hidden="true"
              />
              <span className="font-body text-[13px] font-medium text-accent">
                Sin comision de deposito
              </span>
            </div>

            {/* Trust note */}
            <div className="flex items-start gap-1.5">
              <Lock
                size={12}
                weight="light"
                className="mt-0.5 shrink-0 text-text-dimmed"
                aria-hidden="true"
              />
              <span className="font-body text-[11px] text-text-dimmed">
                Aprobacion exacta -- nunca pedimos acceso ilimitado a tu USDC
              </span>
            </div>

            {/* CTA */}
            <button
              type="button"
              disabled={!hasAmount || (isBusy && step !== 'done' && step !== 'error')}
              onClick={handleDeposit}
              className={cn(
                'flex w-full items-center justify-center gap-2 rounded-full py-4',
                'font-display text-[16px] font-bold text-accent-foreground',
                'transition-all active:scale-[0.97] focus-visible:outline-none',
                'focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
                'focus-visible:ring-offset-background-surface',
                hasAmount && !isBusy
                  ? 'bg-accent hover:bg-accent-hover'
                  : 'cursor-not-allowed bg-accent/40',
                step === 'done' && 'bg-green-600 hover:bg-green-700',
              )}
              aria-busy={isBusy}
              aria-disabled={!hasAmount || isBusy}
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
            {depositError && (
              <p role="alert" className="text-center font-body text-[13px] text-red-400">
                {depositError}
              </p>
            )}

            <div className="h-px bg-border-subtle" aria-hidden="true" />

            {/* Notes */}
            <div className="flex flex-col gap-2">
              <p className="font-body text-[11px] text-text-dimmed">
                Paso 1 de 2: Aprueba tu wallet para transferir USDC
              </p>
              <div className="flex items-center gap-1.5">
                <ShieldCheck
                  size={12}
                  weight="light"
                  className="shrink-0 text-text-dimmed"
                  aria-hidden="true"
                />
                <span className="font-body text-[11px] text-text-dimmed">
                  Solo aprobacion exacta -- revocada tras el deposito
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StepBadge({
  active,
  done,
  label,
}: {
  active: boolean;
  done: boolean;
  label: string;
}) {
  const cls = done
    ? 'text-green-400 font-medium'
    : active
      ? 'text-accent font-medium'
      : 'text-text-dimmed';
  return (
    <span className={cn('font-body text-[13px]', cls)}>
      {done ? '\u2713 ' : ''}
      {label}
    </span>
  );
}
