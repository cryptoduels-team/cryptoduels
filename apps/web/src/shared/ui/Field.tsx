'use client';

import { type InputHTMLAttributes, type ReactNode, useId } from 'react';

import { cn } from '@/shared/lib/cn';

/**
 * Form field: label, control, and one message line that is either the hint or
 * the error (design/HANDOFF-v2.md §5). The message is wired through
 * aria-describedby so a screen reader hears it, and the error also sets
 * aria-invalid — state is never colour alone.
 *
 * The control is 44px tall like the rest of the system: the design's minimum
 * touch height (§3.4).
 */
export function Field({
  label,
  hint,
  error,
  id,
  className,
  ...props
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
} & InputHTMLAttributes<HTMLInputElement>) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-message`;
  const message = error ?? hint;
  const invalid = Boolean(error);

  return (
    <div data-slot="field" className={cn('flex flex-col gap-1.5', className)}>
      <label
        htmlFor={inputId}
        className="font-display text-[11px] font-semibold tracking-[0.08em] text-text-secondary uppercase"
      >
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={invalid || undefined}
        aria-describedby={message ? messageId : undefined}
        className={cn(
          'h-11 rounded-md border bg-background px-3 font-mono text-[14px] text-foreground',
          'placeholder:text-text-muted',
          'outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40',
          'disabled:pointer-events-none disabled:opacity-50',
          invalid ? 'border-loss' : 'border-border',
        )}
        {...props}
      />
      {message ? (
        <p
          id={messageId}
          data-slot="field-message"
          className={cn('text-[12px]', invalid ? 'text-loss' : 'text-text-muted')}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
