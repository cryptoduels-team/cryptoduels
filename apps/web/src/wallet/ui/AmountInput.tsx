'use client';

import { cn } from '@/shared/lib/cn';
import { isValidAmountInput } from '@/wallet/lib/amount-validator';

interface AmountInputProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  label?: string;
  sublabel?: string;
  placeholder?: string;
  className?: string;
  /**
   * Locks the input so the user cannot edit the value mid-flow. Closes an
   * R3 cross-model HIGH on DepositPage: editing during a 2-step approve+
   * deposit transaction desyncs the displayed amount from the on-chain
   * commitment (the approval is for X but the UI now reads Y). Defaults
   * to false; pages opt-in by passing `disabled={isBusy}`.
   */
  disabled?: boolean;
  /** WCAG 3.3.1: links input to error message element for screen readers */
  errorId?: string;
  /** WCAG 3.3.1: marks input as invalid for screen readers */
  invalid?: boolean;
}

export function AmountInput({
  value,
  onChange,
  id = 'amount-input',
  label = 'Cantidad',
  sublabel,
  placeholder = '0.00',
  className,
  disabled = false,
  errorId,
  invalid,
}: AmountInputProps) {
  // FP: `handleChange` is the canonical React idiom for `onChange` handlers.
  // The rule wants action-named handlers (`saveProfile`, `toggleSidebar`) but
  // here the handler IS the change event boundary — it validates raw input
  // and delegates the domain action via the `onChange` prop. Renaming it
  // (e.g. `validateAndPropagateAmount`) shifts the meaning to the action
  // taken by the parent, breaking the locality of the validator.
  // react-doctor-disable-next-line react-doctor/no-generic-handler-names
  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    if (isValidAmountInput(raw)) {
      onChange(raw);
    }
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {(label || sublabel) && (
        <div className="flex items-center justify-between">
          {label && (
            <label htmlFor={id} className="font-body text-[13px] font-medium text-text-secondary">
              {label}
            </label>
          )}
          {sublabel && (
            <span className="font-body text-[12px] text-text-dimmed tabular-nums">{sublabel}</span>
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
          // react-doctor-disable-next-line react-doctor/no-generic-handler-names
          onChange={handleChange}
          placeholder={placeholder}
          disabled={disabled}
          aria-describedby={errorId}
          aria-invalid={invalid || undefined}
          className={cn(
            'min-w-0 flex-1 bg-transparent',
            'font-mono text-[36px] font-semibold leading-none text-foreground',
            'placeholder:text-text-dimmed',
            'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
            disabled && 'cursor-not-allowed opacity-60',
          )}
          aria-label="Monto en USDC"
        />
        <span className="font-mono text-[16px] font-semibold text-text-muted">USDC</span>
      </div>
    </div>
  );
}
