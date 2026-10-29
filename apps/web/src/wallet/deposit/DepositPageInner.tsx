'use client';

import { ArrowLeftIcon, SpinnerGapIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { cn } from '@/shared/lib/cn';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { formatUSDC } from '@/shared/lib/format';
import { formatUSDCDisplay, isPositiveUSDC } from '@/shared/lib/usdc';
import { Button } from '@/shared/ui/button';
import { DEPOSIT_QUICK_AMOUNTS } from '@/wallet/data/transaction-types';
import { DepositSummaryCard } from '@/wallet/deposit/DepositSummaryCard';
import { StepIndicator } from '@/wallet/deposit/StepIndicator';
import { type DepositStep, useDepositFlow } from '@/wallet/hooks/useDepositFlow';
import { TrustStrip } from '@/wallet/shared/TrustStrip';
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

/**
 * Deposit page inner — matches Frame 08 geometry:
 * - Body: vertical, gap 20, padding [26, 64]
 * - Head: space_between, alignItems end; left = eyebrow + h1 + subtitle, right = StepIndicator
 * - Row: Form (flex-1, gap 18, padding 26) + Summary (gap 16, padding 26)
 * - Bottom: TrustStrip (padding [16, 0, 0, 0], top border, space_between)
 */
export function DepositPageInner() {
  const errorId = useId();
  const [amount, setAmount] = useState('10.00');
  const depositFlow = useDepositFlow();
  const { step, error: depositError, isBusy, deposit, reset, usdcBalance, address } = depositFlow;

  const hasAmount = amount !== '' && isPositiveUSDC(amount);
  const isApproveStep = step === 'approving' || step === 'approve-confirming';
  const isDepositStep = step === 'depositing' || step === 'deposit-confirming';
  // Wallet-connected gate: prevents the click handler from racing with a
  // transient `useAccount().address === undefined` render. The early guard
  // inside `useDepositFlow.deposit()` still fires defensively, but the user
  // never sees the "Wallet no conectada" error path because the CTA refuses
  // to dispatch in the first place (recorded as engram #1640).
  const isWalletReady = !!address;

  // Determine visual step for StepIndicator
  // Step 3 ("Acreditado") shows after deposit-confirming or done.
  const visualStep: 1 | 2 | 3 =
    step === 'deposit-confirming' || step === 'done' ? 3 : isDepositStep ? 2 : 1;

  // Display wallet USDC balance (2-decimal fixed format for consistency).
  const _walletBalanceDisplay =
    usdcBalance !== undefined ? `${formatUSDC(usdcBalance)} USDC` : '--';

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
    if (!isWalletReady) return 'Conectar billetera primero';
    return hasAmount ? `Depositar ${formatUSDCDisplay(amount)} USDC` : 'Depositar USDC';
  }

  return (
    <div className="min-h-[100dvh] bg-background">
      {/* Body: gap 20, padding [26, 64] */}
      <div className="mx-auto flex max-w-[1280px] flex-col gap-5 px-6 py-6">
        {/* Head: eyebrow + h1 + subtitle on left, StepIndicator on right */}
        <div className="flex items-end justify-between">
          <div className="flex flex-col gap-2">
            <span className="font-body text-[9.5px] font-medium uppercase tracking-[0.1em] text-brand">
              Billetera / depósito
            </span>
            <h1 className="font-display text-[32px] font-semibold tracking-[-0.5px] text-foreground">
              Depositar USDC
            </h1>
            <p className="font-body text-[13px] text-text-muted">
              El saldo se acredita en el vault de Ronin, no en una base de datos.
            </p>
          </div>

          <StepIndicator
            currentStep={visualStep}
            labels={['Monto', 'Firma', 'Acreditado']}
            ariaLabel="Pasos del depósito"
          />
        </div>

        {/* Row: Form + Summary side by side */}
        <div className="flex flex-col gap-4 lg:flex-row">
          {/* Form panel — flex-1, gap 18, padding 26 */}
          <div className="flex-1">
            <div className="flex flex-col gap-4.5 rounded-xl border border-line bg-background-surface p-6.5">
              {/* Back link */}
              <Link
                href="/wallet"
                className={cn(
                  'flex items-center gap-1.5',
                  'font-body text-[13px] font-medium text-text-muted',
                  'transition-colors hover:text-text-secondary',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                )}
                aria-label="Volver a billetera"
              >
                <ArrowLeftIcon size={14} weight="light" aria-hidden="true" />
                Volver
              </Link>

              {/* Amount input — label "MONTO EN USDC", min sublabel */}
              <AmountInput
                value={amount}
                onChange={setAmount}
                label="MONTO EN USDC"
                sublabel="MÍNIMO 1,00"
                disabled={isBusy}
                errorId={depositError ? `${errorId}-deposit-error` : undefined}
                invalid={!!depositError}
              />

              {/* Quick amount pills — design: 5 / 10 / 25 / 50 / 100 */}
              <QuickAmountPills
                amounts={DEPOSIT_QUICK_AMOUNTS}
                selected={amount}
                onSelect={setAmount}
                disabled={isBusy}
              />

              {/* Recibirás section — "RECIBIRÁS … SIN COMISIÓN" */}
              <div className="flex items-center justify-between">
                <div className="flex flex-col gap-1">
                  <span className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
                    Recibirás
                  </span>
                  <span className="font-mono text-[20px] font-semibold text-win">
                    {amount} USDC
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-win/10 px-2 py-0.5 font-body text-[10px] font-semibold uppercase tracking-[0.1em] text-win">
                    Sin comisión
                  </span>
                </div>
              </div>

              {/* Network info — "Red Ronin · USDC" */}
              <div className="flex items-center gap-3 rounded-lg px-4 py-3 bg-background-sunken border border-line">
                <span className="font-body text-[12px] font-medium text-text-dimmed shrink-0">
                  Red Ronin · USDC
                </span>
              </div>

              {/* 2-step inline progress (only visible during transaction) */}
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
                    —
                  </span>
                  <StepBadge active={isDepositStep} done={step === 'done'} label="2. Depositar" />
                </div>
              )}

              {/* CTA */}
              <Button
                type="button"
                size="lg"
                disabled={
                  // done/error must stay dismissable regardless of wallet state — the
                  // deposit is already on-chain by then, the click only resets the UI
                  // (cross-model R1 MEDIUM: appending !isWalletReady at the top of
                  // the gate would trap users in an unrecoverable state if wagmi
                  // flips back to undefined post-success).
                  step !== 'done' && step !== 'error' && (!isWalletReady || !hasAmount || isBusy)
                }
                onClick={handleDeposit}
                aria-busy={isBusy}
                aria-disabled={
                  step !== 'done' && step !== 'error' && (!isWalletReady || !hasAmount || isBusy)
                }
                className={cn(
                  'w-full',
                  isWalletReady && hasAmount && !isBusy ? '' : 'bg-accent/40',
                  step === 'done' && 'bg-accent-dark hover:bg-accent',
                )}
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
              </Button>

              {/* Hint */}
              <p className="font-body text-[11px] text-text-dimmed">
                Se abrirá tu wallet para firmar. El gas de esta firma lo pagas tú.
              </p>

              {/* Error */}
              {depositError && (
                <p
                  id={`${errorId}-deposit-error`}
                  role="alert"
                  className="font-body text-[13px] text-danger-hover"
                >
                  {depositError}
                </p>
              )}
            </div>
          </div>

          {/* Summary panel — gap 16, padding 26 */}
          <DepositSummaryCard amount={amount} destination={isWalletReady ? address : undefined} />
        </div>
      </div>

      {/* Bottom trust strip */}
      <TrustStrip />
    </div>
  );
}

function StepBadge({ active, done, label }: { active: boolean; done: boolean; label: string }) {
  // `data-state` provides a semantic hook for tests so they don't query the
  // implementation-coupled className (R3 cross-model MEDIUM — engram #1264).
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
