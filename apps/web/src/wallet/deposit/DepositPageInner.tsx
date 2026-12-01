'use client';

import {
  ArrowLeftIcon,
  ClockIcon,
  LockIcon,
  ShieldCheckIcon,
  SpinnerGapIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { cn } from '@/shared/lib/cn';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { formatUSDC } from '@/shared/lib/format';
import { formatUSDCDisplay, isPositiveUSDC } from '@/shared/lib/usdc';
import { DEPOSIT_QUICK_AMOUNTS } from '@/wallet/data/transaction-types';
import { StepIndicator } from '@/wallet/deposit/StepIndicator';
import { type DepositStep, useDepositFlow } from '@/wallet/hooks/useDepositFlow';
import { AmountInput } from '@/wallet/ui/AmountInput';
import { QuickAmountPills } from '@/wallet/ui/QuickAmountPills';

const STEP_LABELS: Record<DepositStep, string> = {
  idle: 'Aprobar USDC',
  checking: 'Verificando...',
  approving: 'Confirma en billetera…',
  'approve-confirming': 'Confirmando aprobación…',
  depositing: 'Confirma depósito…',
  'deposit-confirming': 'Confirmando depósito…',
  done: 'Depositado',
  error: 'Reintentar',
};

export function DepositPageInner() {
  const errorId = useId();
  const [amount, setAmount] = useState('50.00');
  const depositFlow = useDepositFlow();
  const { step, error: depositError, isBusy, deposit, reset, usdcBalance, address } = depositFlow;

  const hasAmount = amount !== '' && isPositiveUSDC(amount);
  const isApproveStep = step === 'approving' || step === 'approve-confirming';
  const isDepositStep = step === 'depositing' || step === 'deposit-confirming';
  // Wallet-connected gate: prevents the click handler from racing with a
  // transient `useAccount().address === undefined` render. The early guard
  // inside `useDepositFlow.deposit()` still fires defensively, but the user
  // never sees the "Billetera no conectada" error path because the CTA refuses
  // to dispatch in the first place (engram #1640 follow-up).
  const isWalletReady = !!address;

  // Determine visual step for StepIndicator
  const visualStep: 1 | 2 = isDepositStep || step === 'done' ? 2 : 1;

  // Display wallet USDC balance (2-decimal fixed format for consistency).
  const walletBalanceDisplay = usdcBalance !== undefined ? `${formatUSDC(usdcBalance)} USDC` : '--';

  // @security Deposit flow: exact USDC approval (never unlimited) followed by
  // vault deposit. Amount validated by isPositiveUSDC before enabling the button.
  // useDepositFlow handles the 2-step approve+deposit on-chain sequence.
  async function handleDeposit() {
    if (step === 'done') {
      reset();
      return;
    }
    // step === 'error' → fall through: "Reintentar" re-triggers the same
    // mutation with the same amount (cashier C3). The machine's START event
    // clears the stale error, and no tx left the wallet in the error state
    // (a receipt-wait timeout stays in its confirming step — verifiable
    // on-chain, no retry), so retrying cannot double-send.
    if (IS_MOCK_MODE) return;
    await deposit(amount);
  }

  function getButtonLabel(): string {
    if (step === 'done') return 'Depositado';
    if (step === 'error') return 'Reintentar';
    if (isBusy) return STEP_LABELS[step];
    if (!isWalletReady) return 'Conectar billetera primero';
    return hasAmount ? `Aprobar ${formatUSDCDisplay(amount)} USDC` : 'Aprobar USDC';
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      {/* Page header */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-1.5 px-6 pb-2 pt-[108px]">
        <h1 className="font-display text-[36px] font-semibold tracking-[-0.8px] text-foreground text-center">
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
          aria-label="Volver a billetera"
        >
          <ArrowLeftIcon size={14} weight="light" aria-hidden="true" />
          Volver
        </Link>

        <div className="rounded-[24px] border border-border-subtle bg-background-subtle p-1.5">
          <div className="flex flex-col gap-5 rounded-[20px] bg-background-surface p-7">
            {/* AmountInput is locked while busy so the user cannot edit the
                value mid-2-step flow — prevents UI/on-chain desync where the
                approval signs amount X but the displayed amount is later Y
                (R3 cross-model HIGH). */}
            <AmountInput
              value={amount}
              onChange={setAmount}
              label="Cantidad"
              sublabel={`Balance billetera: ${walletBalanceDisplay}`}
              disabled={isBusy}
              errorId={depositError ? `${errorId}-deposit-error` : undefined}
              invalid={!!depositError}
            />

            <QuickAmountPills
              amounts={DEPOSIT_QUICK_AMOUNTS}
              selected={amount}
              onSelect={setAmount}
            />

            {/* 2-step progress (only visible during transaction) */}
            {isBusy && (
              <div
                className="flex items-center gap-3 text-sm"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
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
              <ShieldCheckIcon
                size={14}
                weight="light"
                className="shrink-0 text-accent"
                aria-hidden="true"
              />
              <span className="font-body text-[13px] font-medium text-accent">
                Sin comisión de depósito
              </span>
            </div>

            {/* Trust note */}
            <div className="flex items-start gap-1.5">
              <LockIcon
                size={12}
                weight="light"
                className="mt-0.5 shrink-0 text-text-dimmed"
                aria-hidden="true"
              />
              <span className="font-body text-[11px] text-text-dimmed">
                Aprobación exacta: nunca pedimos acceso ilimitado a tu USDC
              </span>
            </div>

            {/* CTA */}
            <button
              type="button"
              disabled={
                // done/error must stay dismissable regardless of wallet state — the
                // deposit is already on-chain by then, the click only resets the UI
                // (cross-model R1 MEDIUM: appending !isWalletReady at the top of
                // the gate would trap users in an unrecoverable state if wagmi
                // flips back to undefined post-success).
                step !== 'done' && step !== 'error' && (!isWalletReady || !hasAmount || isBusy)
              }
              onClick={handleDeposit}
              className={cn(
                'flex w-full items-center justify-center gap-2 rounded-full py-4',
                'font-display text-[16px] font-bold text-accent-foreground',
                'transition-[colors,transform] active:scale-[0.97] focus-visible:outline-none',
                'focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
                'focus-visible:ring-offset-background-surface',
                isWalletReady && hasAmount && !isBusy
                  ? 'bg-accent hover:bg-accent-hover'
                  : 'cursor-not-allowed bg-accent/40',
                // done keeps bg-accent: ink-on-accent-dark is sub-AA (4.06:1).
                step === 'done' && 'bg-accent hover:bg-accent',
              )}
              aria-busy={isBusy}
              aria-disabled={
                step !== 'done' && step !== 'error' && (!isWalletReady || !hasAmount || isBusy)
              }
            >
              {isBusy && (
                <SpinnerGapIcon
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
              <p
                id={`${errorId}-deposit-error`}
                role="alert"
                className="text-center font-body text-[13px] text-danger-hover"
              >
                {depositError}
              </p>
            )}

            <div className="h-px bg-border-subtle" aria-hidden="true" />

            {/* Notes */}
            <div className="flex flex-col gap-2">
              <p className="font-body text-[11px] text-text-dimmed">
                Paso 1 de 2: Aprueba tu billetera para transferir USDC
              </p>
              {/* Crediting rule (cashier C2): the worker's event listener only
                  credits blocks at `latest − 2` (DEFAULT_CONFIRMATION_MARGIN = 2,
                  apps/worker/src/events/listener-recovery-strategy.ts), so the
                  balance is playable once the deposit confirms on the network. */}
              <div className="flex items-center gap-1.5">
                <ClockIcon
                  size={12}
                  weight="light"
                  className="shrink-0 text-text-dimmed"
                  aria-hidden="true"
                />
                <span className="font-body text-[11px] text-text-dimmed">
                  Tu saldo se actualiza cuando tu depósito se confirma en la red (margen de 2
                  bloques)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <ShieldCheckIcon
                  size={12}
                  weight="light"
                  className="shrink-0 text-text-dimmed"
                  aria-hidden="true"
                />
                <span className="font-body text-[11px] text-text-dimmed">
                  Solo aprobación exacta: se revoca tras el depósito
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StepBadge({ active, done, label }: { active: boolean; done: boolean; label: string }) {
  // `data-state` provides a semantic hook for tests so they don't query the
  // implementation-coupled className (R3 cross-model MEDIUM \u2014 engram #1264).
  // The visual classes follow the state; tests assert state directly.
  const state: 'done' | 'active' | 'inactive' = done ? 'done' : active ? 'active' : 'inactive';
  const cls =
    state === 'done'
      ? 'text-text-accent font-medium'
      : state === 'active'
        ? 'text-accent font-medium'
        : 'text-text-dimmed';
  return (
    <span data-state={state} className={cn('font-body text-[13px]', cls)}>
      {done ? '\u2713 ' : ''}
      {label}
    </span>
  );
}
