import { InfoIcon, LockSimpleIcon } from '@phosphor-icons/react/dist/ssr';
import { cn } from '@/shared/lib/cn';
import { isPositiveUSDC } from '@/shared/lib/usdc';

interface EscrowCardProps {
  escrowBalance: string;
  className?: string;
}

export function EscrowCard({ escrowBalance, className }: EscrowCardProps) {
  // @security Escrow displays funds locked by active duels. Numeric zero
  // comparison (string-safe BigInt via compareUSDC) — robust to any zero
  // representation a real escrow hook might emit ("0", "0.00", "0.000000"),
  // not just the "0.00" display sentinel. A false-positive lock would wrongly
  // tell the user their funds are locked.
  const hasEscrow = isPositiveUSDC(escrowBalance);

  return (
    <div
      className={cn(
        'rounded-[16px] border border-border-subtle p-1',
        'bg-background-sunken',
        className,
      )}
    >
      <div className="flex items-center justify-between rounded-[12px] bg-background-subtle px-5 py-4 shadow-[var(--shadow-inner)]">
        <div className="flex items-center gap-3">
          <span
            className="flex size-8 items-center justify-center rounded-full bg-border"
            data-testid="escrow-lock-state"
            data-state={hasEscrow ? 'active' : 'inactive'}
            role="img"
            aria-label={hasEscrow ? 'Fondos bloqueados en escrow' : 'Sin fondos en escrow'}
          >
            <LockSimpleIcon
              size={14}
              weight="bold"
              className={cn(hasEscrow ? 'text-warning' : 'text-text-muted')}
            />
          </span>
          <div className="flex flex-col gap-0.5">
            <span className="font-body text-[10px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              En escrow
            </span>
            <div className="flex items-baseline gap-2" aria-live="polite" aria-atomic="true">
              <span className="font-mono text-[22px] font-semibold leading-none text-text-dimmed">
                {escrowBalance}
              </span>
              <span className="font-mono text-[14px] font-medium text-text-muted">USDC</span>
            </div>
          </div>
        </div>
        <InfoIcon size={18} weight="light" className="text-text-muted" aria-hidden="true" />
      </div>
    </div>
  );
}
