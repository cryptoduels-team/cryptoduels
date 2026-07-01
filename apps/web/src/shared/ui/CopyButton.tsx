'use client';

import { useState, useCallback } from 'react';
import { Clipboard, Check } from '@phosphor-icons/react/dist/ssr';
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
 */
export function CopyButton({ value, label = 'Copiar', className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable (insecure context) — silently fail
    }
  }, [value]);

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
          <Check size={14} weight="bold" className="text-accent" aria-hidden="true" />
          ¡Copiado!
        </>
      ) : (
        <>
          <Clipboard size={14} weight="light" aria-hidden="true" />
          {label}
        </>
      )}
    </button>
  );
}
