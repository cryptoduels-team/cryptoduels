'use client';

import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';
import { BalanceCard } from '@/wallet/balance/BalanceCard';
import { EscrowCard } from '@/wallet/balance/EscrowCard';
import { TransactionList } from '@/wallet/balance/TransactionList';
import { useWallet } from '@/wallet/context/MockWalletProvider';

export function WalletOverview() {
  const { balance, escrowBalance, transactions } = useWallet();

  return (
    <div className="min-h-[100dvh] bg-background px-4 pb-16 pt-8 sm:px-6 lg:px-[60px]">
      {/* Two-column layout */}
      <div className="mx-auto flex max-w-[1320px] flex-col gap-10 lg:flex-row lg:items-start lg:gap-[60px]">

        {/* Left column: balance + escrow + action buttons */}
        <div className="flex flex-col gap-6 lg:w-[756px] lg:shrink-0">
          <div className="flex flex-col gap-3">
            <EyebrowBadge>Your Wallet</EyebrowBadge>
            <h1 className="font-display text-[32px] font-bold tracking-[-0.5px] text-foreground">
              Balance
            </h1>
          </div>

          <BalanceCard balance={balance} />
          <EscrowCard escrowBalance={escrowBalance} />
        </div>

        {/* Right column: transactions */}
        <div className="min-w-0 flex-1">
          <TransactionList transactions={transactions} />
        </div>
      </div>
    </div>
  );
}
