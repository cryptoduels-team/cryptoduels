'use client';

import type { ReactNode } from 'react';

/**
 * Duel visual panel — the left half of the resolving screen in the master
 * design (frame 04, "Visual"): 720 px wide, 24 px padding, an eyebrow, a
 * 24 px title, an 11.5 px explanation, the two dice and the seed bars.
 *
 * Rule about the seed bars: 32 slots, 6 px tall, 3 px apart - the design's
 * dimensions. The design fills ten of them with the brand colour while the
 * callback is still pending, but those ten would be decoration pretending to
 * be data. A bar turns brand only when the app actually has seed material to
 * show, so a pending round reads as a row of neutral slots.
 */

const SEED_BAR_COUNT = 32;

interface DuelVisualPanelProps {
  /** Small uppercase line above the title. */
  eyebrow: string;
  /** The headline, e.g. "Esperando la aleatoriedad." */
  title: string;
  /** One or two sentences explaining what is happening and why. */
  explanation: string;
  /** The rolling visuals: dice, tiles, board - whatever the game shows. */
  children?: ReactNode;
  /** Small caption above the bars, e.g. "SEMILLA VRF · PENDIENTE DE CALLBACK". */
  seedLabel: string;
  /** How many of the 32 bars carry the brand colour. 0 while pending. */
  seedFilled?: number;
}

export function DuelVisualPanel({
  eyebrow,
  title,
  explanation,
  children,
  seedLabel,
  seedFilled = 0,
}: DuelVisualPanelProps) {
  const filled = Math.max(0, Math.min(SEED_BAR_COUNT, Math.round(seedFilled)));

  return (
    <div className="flex w-full flex-col gap-4 rounded-2xl bg-background-surface p-6 lg:w-[720px]">
      <div className="flex flex-col gap-2">
        <span className="font-display text-[9.5px] font-semibold uppercase tracking-[0.14em] text-accent">
          {eyebrow}
        </span>
        <h2 className="font-display text-[24px] font-semibold leading-tight text-foreground">
          {title}
        </h2>
        <p className="font-body text-[11.5px] leading-relaxed text-text-muted">{explanation}</p>
      </div>

      {children && (
        <div className="flex items-center justify-center gap-[18px] py-2.5">{children}</div>
      )}

      <div className="flex flex-col gap-2">
        <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
          {seedLabel}
        </span>
        <div className="flex h-1.5 items-stretch gap-[3px]" aria-hidden="true">
          {Array.from({ length: SEED_BAR_COUNT }, (_, index) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length decorative scale
              key={index}
              className={`flex-1 rounded-[1px] ${index < filled ? 'bg-accent' : 'bg-border-bright'}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** One die face, 92 px as the design draws it. Empty until revealed. */
export function DuelDie({ value }: { value?: ReactNode }) {
  return (
    <div className="flex h-[92px] w-[92px] items-center justify-center rounded-2xl bg-background-subtle">
      <span className="font-display text-[40px] font-semibold leading-none text-text-muted">
        {value ?? '?'}
      </span>
    </div>
  );
}
