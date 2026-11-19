/**
 * Countdown / CommitCountdown — remaining time derived from the deadline.
 *
 * Pure display components, no providers needed: fake timers drive the ticks.
 */

import { render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommitCountdown, Countdown } from './QueueCountdown';

const nowSecs = () => Math.floor(Date.now() / 1000);

afterEach(() => {
  vi.useRealTimers();
});

describe('Countdown', () => {
  it('QC.1 — a later expiresAt prop resets the countdown to the new deadline', () => {
    vi.useFakeTimers();
    const { rerender } = render(<Countdown expiresAt={BigInt(nowSecs() + 100)} />);
    expect(screen.getByText('1:40')).toBeInTheDocument();
    // Re-entering the queue (or a renewal) delivers a later deadline: the
    // display must follow it, not keep counting the old one.
    rerender(<Countdown expiresAt={BigInt(nowSecs() + 300)} />);
    expect(screen.getByText('5:00')).toBeInTheDocument();
  });

  it('QC.2 — the countdown ticks consistently across intervals, no drift', () => {
    vi.useFakeTimers();
    render(<Countdown expiresAt={BigInt(nowSecs() + 10)} />);
    expect(screen.getByText('0:10')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    // Exactly two seconds later: a single long-lived interval must show 0:08.
    expect(screen.getByText('0:08')).toBeInTheDocument();
  });

  it('QC.3 — an expired deadline shows 0:00', () => {
    vi.useFakeTimers();
    render(<Countdown expiresAt={BigInt(nowSecs() + 2)} />);
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(screen.getByText('0:00')).toBeInTheDocument();
  });
});

describe('CommitCountdown', () => {
  // F-D adaptation: CommitCountdown now receives the remaining seconds
  // computed by its parent (one interval per deadline, not one per
  // component), so these tests feed the remaining value directly — the
  // prop-change semantics (new deadline → display follows) are preserved.
  it('QC.4 — a later remainingSeconds value resets the countdown', () => {
    vi.useFakeTimers();
    const { rerender } = render(<CommitCountdown remainingSeconds={100} />);
    expect(screen.getByText('1:40')).toBeInTheDocument();
    rerender(<CommitCountdown remainingSeconds={300} />);
    expect(screen.getByText('5:00')).toBeInTheDocument();
  });

  it('QC.5 — a missing remaining value (undefined on the wire) renders 0:00, not NaN', () => {
    vi.useFakeTimers();
    render(<CommitCountdown remainingSeconds={undefined} />);
    expect(screen.getByText('0:00')).toBeInTheDocument();
  });
});
