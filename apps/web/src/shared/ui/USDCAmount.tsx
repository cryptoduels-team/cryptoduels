import { cn } from '@/shared/lib/cn';

interface USDCAmountProps {
  amount: string;
  size?: 'sm' | 'md' | 'lg';
  showSign?: boolean;
  /** Colour for the numeric value: neutral (foreground), positive (accent), or negative (danger). */
  variant?: 'neutral' | 'positive' | 'negative';
  /** Colour for the "USDC" ticker label: 'brand' keeps the asset-blue, 'inline' uses app hierarchy.
   * Default is 'inline' so new consumers opt into the app hierarchy; callers that want
   * the asset-identity blue pass `tickerVariant="brand"`.
   * @default 'inline'
   */
  tickerVariant?: 'brand' | 'inline';
  className?: string;
}

const sizeConfig = {
  sm: {
    amount: 'text-[12px] font-semibold',
    label: 'text-[11px] font-medium',
  },
  md: {
    amount: 'text-[13px] font-semibold',
    label: 'text-[11px] font-medium',
  },
  lg: {
    amount: 'text-[22px] font-bold',
    label: 'text-[11px] font-medium',
  },
};

const variantConfig = {
  neutral: 'text-foreground',
  positive: 'text-accent',
  negative: 'text-danger',
};

function getSignPrefix(showSign: boolean, variant: 'neutral' | 'positive' | 'negative'): string {
  if (!showSign) return '';
  if (variant === 'positive') return '+';
  if (variant === 'negative') return '-';
  return '';
}

export function USDCAmount({
  amount,
  size = 'md',
  showSign = false,
  variant = 'neutral',
  tickerVariant = 'inline',
  className,
}: USDCAmountProps) {
  const prefix = getSignPrefix(showSign, variant);
  const tickerClass = tickerVariant === 'brand' ? 'text-usdc' : 'text-text-muted';

  return (
    <span className={cn('inline-flex items-baseline gap-1 font-mono', className)}>
      <span className={cn(sizeConfig[size].amount, variantConfig[variant])}>
        {prefix}
        {amount}
      </span>
      <span className={cn(sizeConfig[size].label, tickerClass)}>USDC</span>
    </span>
  );
}
