'use client';

import { SealCheck } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';

interface PracticeContextPillProps {
  className?: string;
}

/**
 * Persistent badge visible in all practice mode phases.
 *
 * Design: small pill with a shield icon that communicates the practice
 * context clearly. role="status" so screen readers are aware of the context
 * without interrupting — it is descriptive, not urgent.
 *
 * Invariants:
 *  - NO monetary text (USDC, premio, comisión, etc.)
 *  - Rival is always "Máquina" — this component does not show rival
 *  - Must not reference any on-chain state
 */
export function PracticeContextPill({ className }: PracticeContextPillProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center gap-2 rounded-full px-4 py-2',
        'border border-accent-border-subtle bg-accent-bg-subtle',
        'font-display text-xs font-semibold tracking-wide text-accent',
        className,
      )}
    >
      <SealCheck size={14} weight="light" aria-hidden="true" />
      <span>Modo práctica · Sin dinero real</span>
    </div>
  );
}
