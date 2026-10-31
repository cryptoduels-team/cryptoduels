import { CheckIcon, LockSimpleIcon } from '@phosphor-icons/react/dist/ssr';
import type { ReactNode } from 'react';

/**
 * Verifiable-steps timeline from the master design (frame 04, "Pasos
 * verificables").
 *
 * Why this exists: the product's claim is that the player can check every step
 * on-chain. A panel that *lists* those steps is the claim made visible, and it
 * is also the honest answer to "why is this taking time?".
 *
 * Rule it follows (design/HANDOFF-v2.md §6.7): a step shows a hash only when we
 * actually have one. A fabricated tx hash would be worse than an empty slot -
 * it would look verifiable and be a lie.
 */

export interface DuelStep {
  /** Short label, e.g. "Duelo creado en Ronin". */
  label: string;
  /** Supporting detail: a tx hash, an amount, a request id. */
  detail: string;
  /** `done` shows a check, `active` pulses, `pending` stays muted. */
  state: 'done' | 'active' | 'pending';
}

interface DuelTimelineProps {
  steps: readonly DuelStep[];
  /** Honest footer note; defaults to the design's security line. */
  note?: ReactNode;
}

export function DuelTimeline({ steps, note }: DuelTimelineProps) {
  return (
    <section
      aria-labelledby="duel-timeline-title"
      className="flex w-full flex-col gap-4 rounded-2xl border border-border bg-background-surface p-5"
    >
      <h2
        id="duel-timeline-title"
        className="font-display text-[16px] font-semibold text-foreground"
      >
        Pasos verificables
      </h2>

      <ol className="flex flex-col gap-3">
        {steps.map((step) => (
          <li key={step.label} className="flex items-start gap-3">
            <span
              className={`mt-0.5 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full ${
                step.state === 'done'
                  ? 'bg-success/10 text-success'
                  : step.state === 'active'
                    ? 'bg-accent/10 text-accent'
                    : 'bg-background-elevated text-text-muted'
              }`}
            >
              {step.state === 'done' ? (
                <CheckIcon size={11} weight="bold" aria-hidden="true" />
              ) : (
                <span
                  className={`h-2 w-2 rounded-full ${
                    step.state === 'active' ? 'bg-accent' : 'bg-text-muted'
                  }`}
                  aria-hidden="true"
                />
              )}
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span
                className={`font-body text-[12px] ${
                  step.state === 'active' ? 'text-foreground' : 'text-text-secondary'
                }`}
              >
                {step.label}
              </span>
              <span className="truncate font-body text-[9px] text-text-muted">{step.detail}</span>
            </div>
          </li>
        ))}
      </ol>

      <p className="flex items-start gap-2 rounded-xl bg-background-subtle p-3 font-body text-[9.5px] leading-relaxed text-text-muted">
        <LockSimpleIcon size={13} className="mt-px shrink-0 text-success" aria-hidden="true" />
        <span>{note ?? 'El WebSocket avisa antes, pero la verdad está en el contrato.'}</span>
      </p>
    </section>
  );
}
