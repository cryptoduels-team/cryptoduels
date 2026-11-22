'use client';

import { TIERS } from '@cryptoduels/shared/constants/tiers';
import {
  ArrowLeftIcon,
  ArrowsLeftRightIcon,
  ClockIcon,
  GasPumpIcon,
  SpinnerGapIcon,
} from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { formatUnits, parseUnits } from 'viem';
import { USDC_DECIMALS } from '@/contracts/addresses';
import { cn } from '@/shared/lib/cn';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { truncateAddress } from '@/shared/lib/format';
import { compareUSDC, formatUSDCDisplay, isPositiveUSDC } from '@/shared/lib/usdc';
import { useWallet } from '@/wallet/context/WalletContext';
import { WITHDRAW_QUICK_AMOUNTS } from '@/wallet/data/transaction-types';
import { usePlayerBalance } from '@/wallet/hooks/usePlayerBalance';
import { useWithdrawFlow } from '@/wallet/hooks/useWithdrawFlow';
import { AmountInput } from '@/wallet/ui/AmountInput';
import { QuickAmountPills } from '@/wallet/ui/QuickAmountPills';

// Pre-withdraw fee disclosure (cashier C1): the vault's per-tier duel fee comes
// from the shared TIERS constants — the same source the lobby and the tier
// parity gate read (feeBps changes only via an admin tx) — so no new on-chain
// read is needed. 250–1000 bps → 2.5–10 %.
const MIN_FEE_PCT = Math.min(...TIERS.map((t) => t.feeBps)) / 100;
const MAX_FEE_PCT = Math.max(...TIERS.map((t) => t.feeBps)) / 100;

export function WithdrawPage() {
  const errorId = useId();
  const wallet = useWallet();
  const address = wallet.address ?? undefined;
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
  const [amount, setAmount] = useState('50.00');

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

  // @security Withdraw flow: sends USDC from vault to connected wallet.
  // Amount validated by isPositiveUSDC and compared against on-chain vault balance.
  // Excess-balance check prevents submitting invalid withdrawal amounts.
  async function handleWithdraw() {
    if (step === 'done') {
      reset();
      return;
    }
    // step === 'error' → fall through: "Reintentar" re-triggers the same
    // mutation with the same amount (cashier C3). The machine's WITHDRAW event
    // clears the stale error, and no tx left the wallet in the error state
    // (a receipt-wait timeout stays in 'confirming' — verifiable on-chain, no
    // retry), so retrying cannot double-pay.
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
    <div className="flex min-h-[100dvh] flex-col bg-background">
      {/* Page header */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-1.5 px-6 pb-2 pt-[108px]">
        <h1 className="font-display text-[36px] font-semibold tracking-[-0.8px] text-foreground text-center">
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
          <ArrowLeftIcon size={14} weight="light" aria-hidden="true" />
          Volver
        </Link>

        <div className="rounded-[24px] border border-border-subtle bg-background-subtle p-1.5">
          <div className="flex flex-col gap-5 rounded-[20px] bg-background-surface p-7">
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
                  <span className="font-mono text-[14px] font-semibold text-text-muted">USDC</span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleMax}
                disabled={balanceLoading}
                aria-disabled={balanceLoading}
                className={cn(
                  'rounded-full px-3.5 py-1.5',
                  'font-body text-[12px] font-semibold text-accent',
                  'bg-accent/[0.094] border border-accent/25',
                  'transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                  balanceLoading
                    ? 'cursor-not-allowed opacity-50'
                    : 'hover:bg-accent/[0.14] active:scale-[0.95]',
                )}
                aria-label="Seleccionar monto máximo disponible"
              >
                Max
              </button>
            </div>

            <AmountInput
              value={amount}
              onChange={setAmount}
              errorId={withdrawError ? `${errorId}-withdraw-error` : undefined}
              invalid={!!withdrawError}
            />

            <QuickAmountPills
              amounts={WITHDRAW_QUICK_AMOUNTS}
              selected={amount}
              onSelect={setAmount}
            />

            {/* Pre-withdraw disclosure (cashier C1): method / fee / network /
                time, visible BEFORE the CTA. The fee row is honest about scope:
                the vault fee is charged at duel time per tier — the withdraw
                itself has no fee, only network gas. */}
            <table className="w-full border-collapse">
              <caption className="sr-only">Condiciones del retiro</caption>
              <tbody>
                <tr className="border-b border-border-subtle">
                  <th
                    scope="row"
                    className="py-2 pr-4 text-left font-body text-[11px] font-medium text-text-dimmed"
                  >
                    Método
                  </th>
                  <td className="py-2 text-right font-body text-[12px] text-text-secondary">
                    USDC (on-chain)
                  </td>
                </tr>
                <tr className="border-b border-border-subtle">
                  <th
                    scope="row"
                    className="py-2 pr-4 text-left font-body text-[11px] font-medium text-text-dimmed"
                  >
                    Fee
                  </th>
                  <td className="py-2 text-right font-body text-[12px] text-text-secondary">
                    {`${MIN_FEE_PCT}–${MAX_FEE_PCT} % por duelo según tier · el retiro no tiene fee (solo gas en RON)`}
                  </td>
                </tr>
                <tr className="border-b border-border-subtle">
                  <th
                    scope="row"
                    className="py-2 pr-4 text-left font-body text-[11px] font-medium text-text-dimmed"
                  >
                    Red
                  </th>
                  <td className="py-2 text-right font-body text-[12px] text-text-secondary">
                    Ronin
                  </td>
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="py-2 pr-4 text-left font-body text-[11px] font-medium text-text-dimmed"
                  >
                    Tiempo
                  </th>
                  <td className="py-2 text-right font-body text-[12px] text-text-secondary">
                    ~6 s on-chain
                  </td>
                </tr>
              </tbody>
            </table>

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
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      address ? 'bg-accent' : 'bg-text-dimmed',
                    )}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[13px] font-medium text-foreground/90">
                    {address ? truncateAddress(address) : 'Sin billetera conectada'}
                  </span>
                </div>
                <span className="font-body text-[11px] text-text-dimmed">
                  {address ? 'Billetera conectada' : 'Conecta tu billetera para retirar'}
                </span>
              </div>
            </div>

            {/* CTA — disabled when no address (no destination), no amount,
                excess balance, balance still loading, or hook is busy. The
                !address gate prevents a disconnected user from attempting a
                withdraw; balanceLoading prevents a withdraw against a not-yet-
                known balance. */}
            <button
              type="button"
              disabled={!address || !hasAmount || exceedsBalance || isBusy || balanceLoading}
              onClick={handleWithdraw}
              className={cn(
                'flex w-full items-center justify-center gap-2 rounded-full py-4',
                'font-display text-[16px] font-bold text-accent-foreground',
                'transition-[colors,transform] active:scale-[0.97] focus-visible:outline-none',
                'focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
                'focus-visible:ring-offset-background-surface',
                address && hasAmount && !exceedsBalance && !isBusy && !balanceLoading
                  ? 'bg-accent hover:bg-accent-hover'
                  : 'cursor-not-allowed bg-accent/40',
                step === 'done' && 'bg-accent-dark hover:bg-accent',
              )}
              aria-busy={isBusy}
              aria-disabled={!address || !hasAmount || exceedsBalance || isBusy || balanceLoading}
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
                  className="text-center font-body text-[13px] text-danger-hover"
                >
                  {withdrawError}
                </m.p>
              )}
            </AnimatePresence>

            <div className="h-px bg-border-subtle" aria-hidden="true" />

            {/* Notes */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5">
                <ArrowsLeftRightIcon
                  size={12}
                  weight="light"
                  className="shrink-0 text-text-dimmed"
                  aria-hidden="true"
                />
                <span className="font-body text-[11px] text-text-dimmed">
                  Los retiros se procesan on-chain: una sola transacción
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <GasPumpIcon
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
                <ClockIcon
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
