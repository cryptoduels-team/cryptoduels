'use client';

import { ArrowLeftIcon, SpinnerGapIcon } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { formatUnits, parseUnits } from 'viem';
import { useAccount } from 'wagmi';
import { USDC_DECIMALS } from '@/contracts/addresses';
import { cn } from '@/shared/lib/cn';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { truncateAddress } from '@/shared/lib/format';
import { compareUSDC, formatUSDCDisplay, isPositiveUSDC } from '@/shared/lib/usdc';
import { Button } from '@/shared/ui/button';
import { useWallet } from '@/wallet/context/WalletContext';
import { usePlayerBalance } from '@/wallet/hooks/usePlayerBalance';
import { useWithdrawFlow } from '@/wallet/hooks/useWithdrawFlow';
import { TrustStrip } from '@/wallet/shared/TrustStrip';
import { AmountInput } from '@/wallet/ui/AmountInput';
import { QuickAmountPills } from '@/wallet/ui/QuickAmountPills';
import { WithdrawSummaryCard } from '@/wallet/withdraw/WithdrawSummaryCard';

/**
 * Withdraw page — matches Frame 09 geometry:
 * - Body: vertical, gap 20, padding [26, 64]
 * - Head: space_between, alignItems end; left = eyebrow + h1 + subtitle, right = StepIndicator
 * - Row: Form (flex-1, gap 18, padding 26) + Summary (gap 16, padding 26)
 * - Bottom: TrustStrip (padding [16, 0, 0, 0], top border, space_between)
 *
 * @security Withdraw flow: sends USDC from vault to connected wallet.
 * Amount validated by isPositiveUSDC and compared against on-chain vault balance.
 * Excess-balance check prevents submitting invalid withdrawal amounts.
 */
export function WithdrawPage() {
  const errorId = useId();
  const { address } = useAccount();
  const wallet = useWallet();
  // Mock mode mounts a fake wallet instead of a chain, so there is no vault address
  // to read and `usePlayerBalance` resolves to nothing — which left the headline,
  // the Max button and the exceeds-balance guard with no number to work from. The
  // shared wallet context is populated by both providers, so take the value from
  // there when the mock wallet is the connected one rather than duplicating a
  // literal, which would assert nothing about where the number comes from.
  const isMockBalance = IS_MOCK_MODE && wallet.isConnected;
  // usePlayerBalance.formatted is guaranteed a string by the hook contract, so
  // no defensive `?? '0'` is needed here — the fallback lives inside the hook.
  const { formatted: onChainBalance, balance: onChainBalanceRaw } = usePlayerBalance(address);
  const displayBalance = isMockBalance ? wallet.balance : onChainBalance;
  const balance = isMockBalance ? parseUnits(wallet.balance, USDC_DECIMALS) : onChainBalanceRaw;
  const { step, error: withdrawError, isBusy, withdraw, reset } = useWithdrawFlow();
  const [amount, setAmount] = useState('10.00');

  // `displayBalance` is truncated to 2 decimals for a clean headline. The Max
  // button and the exceeds-balance guard must use the FULL 6-decimal value so
  // the user can drain sub-cent dust (e.g. duel-payout fee remainders) instead
  // of leaving it stranded in the vault. formatUnits trims trailing zeros.
  const maxBalance = balance !== undefined ? formatUnits(balance, USDC_DECIMALS) : '0';
  // Sub-cent dust survives formatUnits as extra decimals. Two decimals would round
  // it away and strand the remainder in the vault, which is what the full-precision
  // value exists to prevent.
  const hasSubCentDust = (maxBalance.split('.')[1]?.length ?? 0) > 2;
  // Max is disabled until the on-chain balance loads — clicking it while
  // `balance` is undefined would set the amount to '0' and lock the withdraw
  // CTA disabled (engram bugfix/withdraw-max-during-balance-load).
  const balanceLoading = balance === undefined;

  const hasAmount = amount !== '' && isPositiveUSDC(amount);
  const exceedsBalance = hasAmount && compareUSDC(amount, maxBalance) > 0;

  function handleMax() {
    // Two decimals when the balance is round, so Max matches the rest of the money
    // surface ('50.00' default, '250.00' pills); the full value only when dust is
    // present, which is the case the precision above is deliberately kept for.
    setAmount(hasSubCentDust ? maxBalance : formatUSDCDisplay(maxBalance));
    // Clear stale error state when the user changes the amount via Max —
    // otherwise the alert + "Reintentar" label persist while they type a new
    // attempt, which is confusing.
    if (step === 'error') reset();
  }

  async function handleWithdraw() {
    if (step === 'done' || step === 'error') {
      reset();
      return;
    }
    // Defense-in-depth against double-submit: the CTA is also disabled when
    // isBusy, but a future refactor (or a stray pointer event during the
    // transition window) could still fire onClick. Block at the handler level
    // so the contract is enforced in two places.
    if (isBusy) return;
    // Defense-in-depth mirror of the CTA disabled gate: never submit a withdraw
    // while the balance is still unknown (balanceLoading) or the amount exceeds
    // it. The button is already disabled in these states; this blocks a stray
    // programmatic click from reaching withdraw() with a bad amount.
    if (balanceLoading || exceedsBalance) return;
    if (IS_MOCK_MODE) return;
    try {
      await withdraw(amount);
    } catch (err) {
      // useWithdrawFlow surfaces errors via state (step: 'error'), never via
      // promise rejection. This catch is defense-in-depth so a future hook
      // refactor that violates that contract can't trigger an unhandled
      // rejection from this onClick handler.
      console.error(
        JSON.stringify({
          action: 'withdraw_page_handler_caught',
          error: err instanceof Error ? err.message : String(err),
          timestamp: Date.now(),
        }),
      );
    }
  }

  function getButtonLabel(): string {
    if (step === 'done') return 'Retirado';
    if (step === 'error') return 'Reintentar';
    if (step === 'withdrawing') return 'Confirma en billetera…';
    if (step === 'confirming') return 'Confirmando retiro…';
    // Checked AFTER the step transitions (a balance re-fetch mid-withdraw must
    // not mask "Confirmando…") but BEFORE exceedsBalance — while the balance
    // loads, maxBalance falls back to '0' and the default amount would otherwise
    // read as "Saldo insuficiente", which is misleading.
    if (balanceLoading) return 'Cargando saldo…';
    if (exceedsBalance) return 'Saldo insuficiente';
    return hasAmount ? `Retirar ${formatUSDCDisplay(amount)} USDC` : 'Retirar USDC';
  }

  // WCAG 2.2: the withdraw progresses through button-label changes that a screen
  // reader does not announce on its own. Mirror the meaningful step transitions
  // into a polite live region. The error step is announced separately by the
  // role="alert" banner, so it is excluded here to avoid double announcements.
  function getStatusAnnouncement(): string {
    if (step === 'withdrawing') return 'Confirma el retiro en tu billetera.';
    if (step === 'confirming') return 'Confirmando el retiro en la red.';
    if (step === 'done') return 'Retiro completado.';
    return '';
  }

  return (
    <div className="min-h-[100dvh] bg-background">
      {/* Body: gap 20, padding [26, 64] */}
      <div className="mx-auto flex max-w-[1280px] flex-col gap-5 px-6 py-6">
        {/* Head: eyebrow + h1 + subtitle on left */}
        <div className="flex items-end justify-between">
          <div className="flex flex-col gap-2">
            <span className="font-body text-[9.5px] font-medium uppercase tracking-[0.1em] text-brand">
              Billetera / retiro
            </span>
            <h1 className="font-display text-[32px] font-semibold tracking-[-0.5px] text-foreground">
              Retirar USDC
            </h1>
            <p className="font-body text-[13px] text-text-muted">
              Solo sale lo disponible. Lo que está en un duelo sigue bloqueado.
            </p>
          </div>
        </div>

        {/* Row: Form + Summary side by side */}
        <div className="flex flex-col gap-4 lg:flex-row">
          {/* Form panel — gap 18, padding 26, r-lg card */}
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

              {/* Amount input — label "MONTO EN USDC", available balance in top-right */}
              <AmountInput
                value={amount}
                onChange={setAmount}
                label="MONTO EN USDC"
                sublabel={balanceLoading ? 'Cargando...' : `DISPONIBLE ${displayBalance} USDC`}
                disabled={isBusy}
                errorId={withdrawError ? `${errorId}-withdraw-error` : undefined}
                invalid={!!withdrawError}
              />

              {/* Quick amount pills — design: 5 / 10 / 25 / 50 / 100 */}
              <div className="flex items-center justify-between">
                <QuickAmountPills
                  amounts={[5, 10, 25, 50, 100]}
                  selected={amount}
                  onSelect={setAmount}
                  disabled={isBusy}
                />
                {/* Max button preserved (S9: extra deliberate) — not in design but existing behavior */}
                <button
                  type="button"
                  onClick={handleMax}
                  disabled={balanceLoading}
                  aria-disabled={balanceLoading}
                  className={cn(
                    'rounded-md px-3.5 py-2',
                    'font-body text-[12px] font-semibold text-brand',
                    'bg-brand/[0.094] border border-brand/25',
                    'transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
                    balanceLoading
                      ? 'cursor-not-allowed opacity-50'
                      : 'hover:bg-brand/[0.14] active:scale-[0.95]',
                  )}
                  aria-label="Seleccionar monto máximo disponible"
                >
                  Máximo
                </button>
              </div>

              {/* Recibirás section — "RECIBIRÁS EN TU WALLET · GAS DE RED" */}
              <div className="flex items-center justify-between">
                <div className="flex flex-col gap-1">
                  <span className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
                    Recibirás en tu wallet
                  </span>
                  <span className="font-mono text-[20px] font-semibold text-win">
                    {amount} USDC
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-foreground/5 px-2 py-0.5 font-body text-[10px] font-semibold uppercase tracking-[0.1em] text-text-muted">
                    Gas de red
                  </span>
                </div>
              </div>

              {/* Network info + destination */}
              <div
                className={cn(
                  'flex items-center gap-3 rounded-lg px-4 py-3 bg-background-sunken border border-line',
                )}
              >
                <span className="font-body text-[12px] font-medium text-text-dimmed shrink-0">
                  Red Ronin · USDC
                </span>
                <span className="ml-auto font-mono text-[12px] text-text-dimmed shrink-0">
                  {address ? truncateAddress(address) : '—'}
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
                    active={step === 'withdrawing'}
                    done={step === 'confirming' || step === 'done'}
                    label="1. Aprobar"
                  />
                  <span className="text-xs text-text-dimmed" aria-hidden="true">
                    —
                  </span>
                  <StepBadge
                    active={step === 'confirming'}
                    done={step === 'done'}
                    label="2. Enviar"
                  />
                </div>
              )}

              {/* CTA */}
              <Button
                type="button"
                size="lg"
                disabled={!address || !hasAmount || exceedsBalance || isBusy || balanceLoading}
                onClick={handleWithdraw}
                aria-busy={isBusy}
                aria-disabled={!address || !hasAmount || exceedsBalance || isBusy || balanceLoading}
                className={cn(
                  'w-full',
                  address && hasAmount && !exceedsBalance && !isBusy && !balanceLoading
                    ? ''
                    : 'bg-accent/40',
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
                Firmas desde tu wallet. El backend no puede mover tu saldo.
              </p>

              {/* Screen-reader-only live region announcing withdraw progress. */}
              <span className="sr-only" role="status" aria-live="polite">
                {getStatusAnnouncement()}
              </span>

              {/* Error */}
              <AnimatePresence>
                {withdrawError && (
                  <m.p
                    key="withdraw-error"
                    id={`${errorId}-withdraw-error`}
                    role="alert"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="font-body text-[13px] text-danger-hover"
                  >
                    {withdrawError}
                  </m.p>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Summary panel — gap 16, padding 26 */}
          <WithdrawSummaryCard amount={amount} destination={address} />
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
