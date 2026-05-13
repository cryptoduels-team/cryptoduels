/**
 * CoinVisual tests — pure 3D coin body. Covers rotateY prop, default size,
 * transition prop, className passthrough, and the heads (C) + tails (X) face
 * letters with their subtexts.
 *
 * No framer-motion involved — the component is intentionally framer-free to
 * preserve transform-style: preserve-3d (D1 exception in source).
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CoinVisual } from '@/games/coin-flip/CoinVisual';

describe('CoinVisual — render contract', () => {
  it('CV.1 — renders aria-hidden body at default size 160px', () => {
    const { container } = render(<CoinVisual rotateY={0} />);
    const body = container.firstElementChild as HTMLElement;
    expect(body).toHaveAttribute('aria-hidden', 'true');
    expect(body).toHaveStyle({ width: '160px', height: '160px' });
  });

  it('CV.2 — rotateY=180 applies the rotateY(180deg) transform', () => {
    const { container } = render(<CoinVisual rotateY={180} />);
    const body = container.firstElementChild as HTMLElement;
    expect(body.style.transform).toBe('rotateY(180deg)');
  });

  it('CV.3 — custom transition prop is wired to the body style', () => {
    const { container } = render(<CoinVisual rotateY={0} transition="transform 1s ease-out" />);
    const body = container.firstElementChild as HTMLElement;
    expect(body.style.transition).toBe('transform 1s ease-out');
  });

  it('CV.4 — default transition is "none" when prop omitted', () => {
    const { container } = render(<CoinVisual rotateY={0} />);
    const body = container.firstElementChild as HTMLElement;
    expect(body.style.transition).toBe('none');
  });

  it('CV.5 — className passthrough lands on the body div', () => {
    const { container } = render(<CoinVisual rotateY={0} className="animate-coin-spin" />);
    expect(container.firstElementChild).toHaveClass('animate-coin-spin');
  });
});

describe('CoinVisual — face content', () => {
  it('CV.6 — both heads (C / Cara) and tails (X / Cruz) faces render', () => {
    render(<CoinVisual rotateY={0} />);
    expect(screen.getByText('C')).toBeInTheDocument();
    expect(screen.getByText('Cara')).toBeInTheDocument();
    expect(screen.getByText('X')).toBeInTheDocument();
    expect(screen.getByText('Cruz')).toBeInTheDocument();
  });

  it('CV.7 — custom size scales the letter font-size (size * 0.28)', () => {
    render(<CoinVisual rotateY={0} size={200} />);
    // size * 0.28 = 56 mathematically, but JS float (200 * 0.28) = 56.0000…01.
    // Compare the parsed number with a tolerance instead of string-equal.
    const letter = screen.getByText('C');
    expect(parseFloat(letter.style.fontSize)).toBeCloseTo(56, 5);
  });
});
