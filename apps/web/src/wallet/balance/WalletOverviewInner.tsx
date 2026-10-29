'use client';

import { useEffect, useState } from 'react';
import { useAccount, useBlockNumber } from 'wagmi';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { BalanceCard } from '@/wallet/balance/BalanceCard';
import { EscrowCard } from '@/wallet/balance/EscrowCard';
import { StatsCard } from '@/wallet/balance/StatsCard';
import { TransactionList } from '@/wallet/balance/TransactionList';
import { WalletTicker } from '@/wallet/balance/WalletTicker';
import { WithdrawBalanceCard } from '@/wallet/balance/WithdrawBalanceCard';
import type { Transaction } from '@/wallet/data/transaction-types';
import { usePlayerBalance } from '@/wallet/hooks/usePlayerBalance';

/**
 * Body of the client-only WalletOverview boundary.
 *
 * Matches Frame 07 geometry:
 * - Body: vertical, gap 18, padding [26, 64]
 * - Head: space_between, alignItems end; left = eyebrow + h1, right = action buttons
 * - Cards: gap 16 — three balance cards (available, escrow, withdrawal) + stats
 * - Transactions: gap 12, padding 24, r-lg card
 * - Security: gap 8, centered trust note
 */
export function WalletOverviewInner() {
  // Mock-mode transaction history mirrors the balance placeholder above: the
  // page has no production data path yet, so in mock mode we surface the same
  // transactions the mock wallet provider exposes.
  //
  // @security LAZY import: mock-transactions runs assertMockMode() at module
  // scope, so a STATIC import would evaluate the guard inside the production
  // bundle and throw on every wallet page load (production console report).
  // The dynamic import keeps the module out of the prod chunk graph entirely
  // — the guard only evaluates when mock mode actually requests it.
  const [mockTransactions, setMockTransactions] = useState<Transaction[]>([]);
  useEffect(() => {
    if (!IS_MOCK_MODE) return;
    let active = true;
    void import('@/wallet/data/mock-transactions')
      .then((mod) => {
        if (active) setMockTransactions(mod.MOCK_TRANSACTIONS);
      })
      // R1 review: a failed chunk load must not surface an unhandled
      // rejection — mock-mode tx history is cosmetic, the empty list is the
      // safe degradation. R2 review: keep a structured diagnostic so the
      // failure is debuggable (repo logging convention).
      .catch((err: unknown) => {
        console.warn(
          JSON.stringify({
            action: 'mock-transactions:load_failed',
            error: err instanceof Error ? err.message : String(err),
          }),
        );
      });
    return () => {
      active = false;
    };
  }, []);
  const transactions = IS_MOCK_MODE ? mockTransactions : [];
  const { address } = useAccount();
  const { formatted: balance } = usePlayerBalance(address);

  // In mock mode, display static mock data. Hook guarantees '0.00' for zero/undefined.
  const displayBalance = IS_MOCK_MODE ? '250.00' : balance;
  // Escrow and in-flight withdrawal have no read on this screen yet (no vault
  // escrow hook, no saga state), so they show the sanctioned zero for
  // unavailable figures (§6.7) rather than a made-up number. When a real
  // source lands, wire it here — these must never become invented data.
  const displayEscrow = '0.00';
  const displayWithdrawal = '0.00';
  const { data: blockNumber } = useBlockNumber({ watch: true });

  return (
    <div className="min-h-[100dvh] bg-background">
      <WalletTicker
        escrowBalance={displayEscrow}
        withdrawalBalance={displayWithdrawal}
        blockNumber={blockNumber}
      />
      <div className="mx-auto flex max-w-[1280px] flex-col gap-[18px] px-6 py-[26px] lg:px-16">
        {/* Head: eyebrow + heading on left, action buttons on right */}
        <div className="flex items-end justify-between">
          <div className="flex flex-col gap-2">
            <span className="font-body text-[9.5px] font-medium uppercase tracking-[0.1em] text-brand">
              Billetera · Ronin
            </span>
            <h1 className="font-display text-[32px] font-semibold tracking-[-0.5px] text-foreground">
              Tu saldo, sin letra pequeña.
            </h1>
            <p className="font-body text-[13px] text-text-muted">
              <span className="sm:hidden">
                El saldo vive en el contrato. Retira aunque el backend esté caído.
              </span>
              <span className="hidden sm:block">
                El saldo vive en el contrato. El backend solo lo muestra.
              </span>
            </p>
          </div>

          {/* Action buttons — deposit (primary) and withdraw (secondary) */}
          <div className="flex items-center gap-2.5">
            <a
              href="/wallet/deposit"
              className="flex items-center justify-center rounded-md bg-brand px-5 py-2.5 font-display text-[14px] font-semibold text-brand-ink transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Depositar
            </a>
            <a
              href="/wallet/withdraw"
              className="flex items-center justify-center rounded-md border border-line px-5 py-2.5 font-display text-[14px] font-semibold text-foreground transition-colors hover:bg-background-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Retirar
            </a>
          </div>
        </div>

        {/* Cards: three balance cards + stats, gap 16 */}
        <div className="flex flex-col gap-4 lg:flex-row">
          {/* Balance cards — equal width on desktop, stack on mobile */}
          <div className="flex flex-1 flex-col gap-4 lg:flex-row">
            <BalanceCard balance={displayBalance} />
            <EscrowCard escrowBalance={displayEscrow} />
            <WithdrawBalanceCard balance={displayWithdrawal} />
          </div>

          {/* Stats panel */}
          <StatsCard
            duelsToday={IS_MOCK_MODE ? 3 : undefined}
            wins={IS_MOCK_MODE ? 2 : undefined}
            losses={IS_MOCK_MODE ? 1 : undefined}
            tier={IS_MOCK_MODE ? 'Bronce III' : undefined}
          />
        </div>

        {/* Transactions: gap 12, padding 24, r-lg card */}
        <div className="overflow-hidden rounded-xl border border-line bg-background-surface">
          <TransactionList transactions={transactions} />
        </div>

        {/* Security trust note: gap 8, centered */}
        <div className="flex items-center justify-center gap-2">
          <div className="size-3 shrink-0 rounded-full bg-win" aria-hidden="true" />
          <span className="font-body text-[12px] text-text-muted">
            Puedes retirar aunque el backend esté caído: la función withdraw del contrato no depende
            de nosotros.
          </span>
        </div>
      </div>
    </div>
  );
}
