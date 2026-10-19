'use client';

import { NumberVisual } from '@/games/higher-lower/NumberVisual';

/**
 * One player's number in the Higher/Lower reveal: the value plus its label.
 *
 * Both sides of the duel are the same component with different props, which is
 * what the two hand-written copies were doing before — same markup, same
 * typography, same comparison semantics, two places to keep in sync.
 */
export function NumberCard({
  label,
  value,
  isRevealed,
  comparison,
}: {
  label: string;
  value: number;
  isRevealed: boolean;
  comparison: 'idle' | 'winner' | 'dimmed';
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <NumberVisual value={value} isRevealed={isRevealed} comparison={comparison} />
      <span
        className="text-sm select-none"
        style={{
          fontFamily: 'var(--font-display)',
          color: 'var(--text-secondary)',
        }}
      >
        {label}
      </span>
    </div>
  );
}
