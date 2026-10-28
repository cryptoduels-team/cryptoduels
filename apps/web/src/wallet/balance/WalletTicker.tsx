import { cn } from '@/shared/lib/cn';

interface WalletTickerProps {
  /** Current escrow balance (funds in active duels) */
  escrowBalance: string;
  /** Current withdrawal-in-flight balance */
  withdrawalBalance: string;
  /** Chain block number (bigint from viem/wagmi, rendered as string) */
  blockNumber?: bigint | number;
  className?: string;
}

/**
 * Wallet overview ticker — thin metrics bar shown below the nav.
 *
 * Matches Frame 07 geometry: gap 28, alignItems center,
 * space_between content, metrics on left and chain info on right.
 */
export function WalletTicker({
  escrowBalance,
  withdrawalBalance,
  blockNumber,
  className,
}: WalletTickerProps) {
  return (
    <div
      className={cn(
        'flex h-8.5 w-full items-center justify-between rounded-t-xl border-b border-line bg-background-surface px-6',
        className,
      )}
    >
      <div className="flex items-center gap-7">
        <div className="flex items-center gap-2">
          <span className="font-body text-[9px] font-medium uppercase tracking-[0.1em] text-text-muted">
            EN JUEGO (ESCROW)
          </span>
          <span className="font-mono text-[10px] font-medium text-foreground">{escrowBalance}</span>
        </div>
        <div className="size-[1px] shrink-0 bg-line-strong" aria-hidden="true" />
        <div className="flex items-center gap-2">
          <span className="font-body text-[9px] font-medium uppercase tracking-[0.1em] text-text-muted">
            EN RETIRO
          </span>
          <span className="font-mono text-[10px] font-medium text-foreground">
            {withdrawalBalance}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="size-1.5 rounded-full bg-win" aria-hidden="true" />
        <span className="font-body text-[9px] font-medium text-text-muted">USDC · Ronin</span>
        {blockNumber !== undefined && (
          <>
            <span className="text-text-dimmed" aria-hidden="true">
              ·
            </span>
            <span className="font-body text-[9px] font-medium text-text-muted">
              Bloque {Number(blockNumber).toLocaleString('es-ES')}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
