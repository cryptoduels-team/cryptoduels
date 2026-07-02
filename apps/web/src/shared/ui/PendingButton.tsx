'use client';

import { SpinnerGap } from '@phosphor-icons/react';
import { useFormStatus } from 'react-dom';

interface PendingButtonProps extends React.ComponentProps<'button'> {
  children: React.ReactNode;
}

/**
 * Submit button that reads form pending state via useFormStatus.
 * MUST be a child of a <form> with an action prop — useFormStatus
 * only reads status from the nearest parent <form>.
 *
 * @see vercel-react-best-practices — useFormStatus pattern
 */
export function PendingButton({ children, disabled, ...props }: PendingButtonProps) {
  const { pending } = useFormStatus();

  return (
    <button
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...props}
    >
      {pending ? (
        <span className="inline-flex items-center gap-2">
          <SpinnerGap className="h-4 w-4 animate-spin" aria-hidden="true" />
          {children}
        </span>
      ) : (
        children
      )}
    </button>
  );
}
