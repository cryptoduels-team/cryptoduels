import { cn } from '@/shared/lib/cn';
import { truncateAddress } from '@/shared/lib/format';

interface PlayerCircleProps {
  address?: string;
  label: string;
  variant?: 'player' | 'opponent' | 'searching';
  size?: 'md' | 'lg' | 'xl';
}

const sizeConfig = {
  md: { circle: 'h-20 w-20', text: 'text-[10px]', label: 'text-[11px]', qText: 'text-[28px]' },
  lg: {
    circle: 'h-[120px] w-[120px]',
    text: 'text-[11px]',
    label: 'text-[13px]',
    qText: 'text-[36px]',
  },
  xl: {
    circle: 'h-[140px] w-[140px]',
    text: 'text-[11px]',
    label: 'text-[12px]',
    qText: 'text-[52px]',
  },
};

const variantConfig = {
  player: {
    border: 'border-2 border-accent',
    bg: 'bg-background-surface',
    dotColor: 'bg-accent',
  },
  opponent: {
    border: 'border-2 border-usdc',
    bg: 'bg-background-surface',
    dotColor: 'bg-usdc',
  },
  searching: {
    border: 'border-2 border-dashed border-accent',
    bg: 'bg-accent-muted/30',
    dotColor: 'bg-accent',
  },
};

export function PlayerCircle({
  address,
  label,
  variant = 'player',
  size = 'lg',
}: PlayerCircleProps) {
  const sizes = sizeConfig[size];
  const styles = variantConfig[variant];
  const isSearching = variant === 'searching';

  return (
    <div role="img" className="flex flex-col items-center gap-2" aria-label={label}>
      {/* Circle */}
      <div
        className={cn(
          'relative flex flex-col items-center justify-center rounded-full',
          sizes.circle,
          styles.border,
          styles.bg,
        )}
        role="img"
        aria-label={isSearching ? 'Buscando oponente' : (address ?? label)}
      >
        {isSearching ? (
          <span className={cn('font-display font-bold text-accent select-none', sizes.qText)}>
            ?
          </span>
        ) : address ? (
          <span
            className={cn(
              'font-mono font-medium text-text-secondary px-2 text-center leading-tight',
              sizes.text,
            )}
          >
            {truncateAddress(address)}
          </span>
        ) : null}
      </div>

      {/* Label */}
      <div className="flex items-center gap-1.5">
        {!isSearching && (
          <span className={cn('h-1.5 w-1.5 rounded-full', styles.dotColor)} aria-hidden="true" />
        )}
        <span className={cn('font-display font-medium text-text-secondary', sizes.label)}>
          {label}
        </span>
      </div>
    </div>
  );
}
