import { ClockIcon } from '@phosphor-icons/react/dist/ssr';
import { cn } from '@/shared/lib/cn';

interface WithdrawBalanceCardProps {
  balance: string;
  className?: string;
}

/**
 * Withdrawal balance card — funds being sent to wallet.
 *
 * Matches Frame 07: same card geometry as BalanceCard and EscrowCard.
 * Shows "En retirada" to avoid ambiguity with "withdrawal" English.
 */
export function WithdrawBalanceCard({ balance, className }: WithdrawBalanceCardProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-5 rounded-xl border border-line bg-background-surface p-6',
        className,
      )}
    >
      <div className="flex flex-col gap-1">
        <span className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
          En retirada
        </span>
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[40px] font-bold leading-none tracking-[-0.04em] text-foreground">
            {balance}
          </span>
          <span className="font-mono text-[16px] font-semibold text-text-muted">USDC</span>
        </div>
        <span className="font-body text-[12px] text-text-dimmed">Enviando a tu billetera</span>
      </div>

      <div className="flex items-center gap-1.5">
        <ClockIcon
          size={14}
          weight="light"
          className="shrink-0 text-text-muted"
          aria-hidden="true"
        />
        <span className="font-body text-[12px] text-text-muted">Procesando on-chain</span>
      </div>
    </div>
  );
}
