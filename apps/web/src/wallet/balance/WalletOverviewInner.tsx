'use client';

import { useEffect, useState } from 'react';
import { CHAIN_ID } from '@/contracts/addresses';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';
import { BalanceCard } from '@/wallet/balance/BalanceCard';
import { EscrowCard } from '@/wallet/balance/EscrowCard';
import { TransactionList } from '@/wallet/balance/TransactionList';
import { useWallet } from '@/wallet/context/WalletContext';
import type { Transaction } from '@/wallet/data/transaction-types';
import { usePlayerBalance } from '@/wallet/hooks/usePlayerBalance';

/**
 * Body of the client-only WalletOverview boundary. Mock mode has no chain to read,
 * so the balance is a fixed placeholder rather than a vault read.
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
  const { address } = useWallet();
  const { formatted: balance } = usePlayerBalance(address ?? undefined);

  // In mock mode, display static mock data. Hook guarantees '0.00' for zero/undefined.
  const displayBalance = IS_MOCK_MODE ? '250.00' : balance;
  const displayEscrow = '0.00';

  return (
    <div className="min-h-[100dvh] bg-background px-4 pb-16 pt-8 sm:px-6 lg:px-[60px]">
      {/* Two-column layout */}
      <div className="mx-auto flex max-w-[1320px] flex-col gap-10 lg:flex-row lg:items-start lg:gap-[60px]">
        {/* Left column: balance + escrow + action buttons */}
        <div className="flex flex-col gap-6 lg:w-[756px] lg:shrink-0">
          <div className="flex flex-col gap-3">
            <EyebrowBadge>Tu billetera</EyebrowBadge>
            <h1 className="font-display text-[32px] font-semibold tracking-[-0.5px] text-foreground">
              Balance
            </h1>
          </div>

          <BalanceCard balance={displayBalance} />
          <EscrowCard escrowBalance={displayEscrow} />
        </div>

        {/* Right column: transactions */}
        <div className="min-w-0 flex-1">
          <TransactionList chainId={CHAIN_ID} transactions={transactions} />
        </div>
      </div>
    </div>
  );
}
