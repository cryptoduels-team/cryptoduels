import { cn } from '@/shared/lib/cn';

/**
 * Inline 2-step progress badge for the deposit/withdraw flows (frame 08/09).
 * `data-state` provides a semantic hook for tests so they don't query the
 * implementation-coupled className (R3 cross-model MEDIUM — engram #1264).
 * The visual classes follow the state; tests assert state directly.
 */
export function StepBadge({
  active,
  done,
  label,
}: {
  active: boolean;
  done: boolean;
  label: string;
}) {
  const state: 'done' | 'active' | 'inactive' = done ? 'done' : active ? 'active' : 'inactive';
  const cls =
    state === 'done'
      ? 'text-text-accent font-medium'
      : state === 'active'
        ? 'text-accent font-medium'
        : 'text-text-dimmed';
  return (
    <span data-state={state} className={cn('font-body text-[13px]', cls)}>
      {done ? '\u2713 ' : ''}
      {label}
    </span>
  );
}
