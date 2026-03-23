'use client';

import { cn } from '@/shared/lib/cn';

interface AmountInputProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  label?: string;
  sublabel?: string;
  placeholder?: string;
  className?: string;
}

export function AmountInput({
  value,
  onChange,
  id = 'amount-input',
  label = 'Cantidad',
  sublabel,
  placeholder = '0.00',
  className,
}: AmountInputProps) {
  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    // Allow digits and up to one decimal point with 2 decimal places
    if (/^\d*\.?\d{0,2}$/.test(raw) || raw === '') {
      onChange(raw);
    }
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {(label || sublabel) && (
        <div className="flex items-center justify-between">
          {label && (
            <label
              htmlFor={id}
              className="font-body text-[13px] font-medium text-text-secondary"
            >
              {label}
            </label>
          )}
          {sublabel && (
            <span className="font-body text-[12px] text-text-dimmed">{sublabel}</span>
          )}
        </div>
      )}

      <div
        className={cn(
          'flex items-center gap-3 rounded-[14px] px-5 py-4',
          'bg-amount-input-bg',
          'border border-amount-input-border',
          'focus-within:border-border-bright',
          'transition-colors',
        )}
      >
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={value}
          onChange={handleChange}
          placeholder={placeholder}
          className={cn(
            'min-w-0 flex-1 bg-transparent',
            'font-mono text-[36px] font-semibold leading-none text-foreground',
            'placeholder:text-text-dimmed',
            'focus:outline-none',
          )}
          aria-label="Monto en USDC"
        />
        <span className="font-mono text-[16px] font-semibold text-usdc">USDC</span>
      </div>
    </div>
  );
}
