'use client';

import { CheckIcon, ClipboardIcon } from '@phosphor-icons/react/dist/ssr';
import { useState } from 'react';
import { cn } from '@/shared/lib/cn';

interface CopyButtonProps {
  /** Text to copy to clipboard */
  value: string;
  /** Accessible label override. Defaults to "Copiar" */
  label?: string;
  className?: string;
}

/**
 * Copy-to-clipboard button with visual feedback.
 * fw3-08: Copies addresses, duel IDs, or tx hashes on click.
 * Shows "¡Copiado!" for 2 seconds, then reverts.
 *
 * NOTE: useCallback removed — React Compiler 1.0 (active in this project)
 * automatically memoizes this handler. Manual memoization is unnecessary
 * overhead that obscures the component's intent.
 */
export function CopyButton({ value, label = 'Copiar', className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      console.error({ event: 'clipboard', action: 'writeText', result: 'denied' });
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={cn(
        'inline-flex items-center gap-1',
        'font-body text-[12px] text-text-dimmed',
        'hover:text-text-secondary transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:rounded-sm',
        className,
      )}
      aria-label={copied ? '¡Copiado!' : label}
    >
      {copied ? (
        <>
          <CheckIcon size={14} weight="bold" className="text-accent" aria-hidden="true" />
          ¡Copiado!
        </>
      ) : (
        <>
          <ClipboardIcon size={14} weight="light" aria-hidden="true" />
          {label}
        </>
      )}
    </button>
  );
}
