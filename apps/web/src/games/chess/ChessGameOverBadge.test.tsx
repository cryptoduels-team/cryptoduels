/**
 * ChessGameOverBadge tests — game-over status pill with 5 reasons + null branch.
 * Covers REASON_LABEL lookup table per ChessGameOverReason enum + null gate.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChessGameOverBadge } from '@/games/chess/ChessGameOverBadge';

describe('ChessGameOverBadge — render contract', () => {
  it('CGOB.1 — renders <div role="status" aria-live="polite">', () => {
    const { container } = render(<ChessGameOverBadge reason="checkmate" />);
    const el = container.querySelector('[role="status"]')!;
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('aria-live', 'polite');
  });
});

describe('ChessGameOverBadge — REASON_LABEL lookup', () => {
  it.each([
    ['checkmate', 'Jaque mate'],
    ['timeout', 'Tiempo agotado'],
    ['resign', 'Rendición'],
    ['draw', 'Tablas (VRF decide)'],
    ['stalemate', 'Ahogado (VRF decide)'],
  ] as const)('CGOB.2 — reason=%s renders label "%s"', (reason, expected) => {
    render(<ChessGameOverBadge reason={reason} />);
    expect(screen.getByText(expected)).toBeInTheDocument();
  });
});

describe('ChessGameOverBadge — null branch', () => {
  it('CGOB.3 — reason=null: outer div renders but NO label paragraph', () => {
    const { container } = render(<ChessGameOverBadge reason={null} />);
    // The wrapper m.div still renders (animation chrome), but no <p> inside.
    const outer = container.querySelector('[role="status"]')!;
    expect(outer).toBeInTheDocument();
    expect(outer.querySelector('p')).toBeNull();
  });
});
