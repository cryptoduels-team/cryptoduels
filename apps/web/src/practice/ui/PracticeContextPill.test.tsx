/**
 * PracticeContextPill tests — persistent badge shown in all practice phases.
 *
 * AC#2: Badge "Modo práctica · Sin dinero real" visible in all phases.
 * AC#3: No USDC/monetary text.
 * AC#8: Accessible role="status", aria-live="polite".
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

// Component under test — will fail (RED) until created
import { PracticeContextPill } from '@/practice/ui/PracticeContextPill';

describe('PracticeContextPill', () => {
  it('PCP.1 — renders with role="status"', () => {
    render(<PracticeContextPill />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('PCP.2 — shows "Modo práctica · Sin dinero real" text', () => {
    render(<PracticeContextPill />);
    expect(screen.getByRole('status')).toHaveTextContent('Modo práctica');
    expect(screen.getByRole('status')).toHaveTextContent('Sin dinero real');
  });

  it('PCP.3 — does not contain USDC, prize, or monetary terminology', () => {
    render(<PracticeContextPill />);
    const text = screen.getByRole('status').textContent ?? '';
    expect(text).not.toMatch(/usdc/i);
    expect(text).not.toMatch(/premio/i);
    expect(text).not.toMatch(/comisión/i);
    expect(text).not.toMatch(/apuesta/i);
    expect(text).not.toMatch(/txHash/i);
  });

  it('PCP.4 — accepts optional className prop without error', () => {
    const { container } = render(<PracticeContextPill className="extra-class" />);
    expect(container.firstChild).not.toBeNull();
  });
});
