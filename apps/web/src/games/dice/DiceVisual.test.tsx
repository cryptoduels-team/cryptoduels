/**
 * DiceVisual tests — pure CSS 3D cube. Covers face rotation, rolling animation
 * toggle, dimmed opacity, invalid face guard with structured log, and dot count
 * per face value (1-6).
 *
 * No framer-motion involved here — the component is intentionally framer-free
 * to preserve transform-style: preserve-3d (D1 exception in source).
 */

import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiceVisual } from '@/games/dice/DiceVisual';

describe('DiceVisual — render contract', () => {
  it('DV.1 — renders an aria-hidden cube body at default size 80px', () => {
    const { container } = render(<DiceVisual face={1} />);
    const cube = container.firstElementChild as HTMLElement;
    expect(cube).toHaveAttribute('aria-hidden', 'true');
    expect(cube).toHaveStyle({ width: '80px', height: '80px' });
  });

  it('DV.2 — face=3 applies the matching FACE_ROTATIONS transform', () => {
    const { container } = render(<DiceVisual face={3} />);
    const cube = container.firstElementChild as HTMLElement;
    expect(cube.style.transform).toBe('rotateX(90deg) rotateY(0deg)');
  });

  it('DV.3 — isRolling=true toggles animate-dice-tumble class and clears the resting transform', () => {
    const { container } = render(<DiceVisual face={2} isRolling />);
    const cube = container.firstElementChild as HTMLElement;
    expect(cube.className).toContain('animate-dice-tumble');
    expect(cube.style.transform).toBe('');
    expect(cube.style.transition).toBe('none');
  });

  it('DV.4 — isDimmed=true sets opacity to 0.5', () => {
    const { container } = render(<DiceVisual face={4} isDimmed />);
    const cube = container.firstElementChild as HTMLElement;
    expect(cube.style.opacity).toBe('0.5');
  });

  it('DV.5 — className passthrough lands on the cube body', () => {
    const { container } = render(<DiceVisual face={1} className="extra-die" />);
    expect(container.firstElementChild).toHaveClass('extra-die');
  });
});

describe('DiceVisual — invalid face guard', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('DV.6 — out-of-range face falls back to 1 and logs a structured error', () => {
    // 7 is out of range; the component should clamp to 1 (FACE_ROTATIONS[1]).
    const { container } = render(<DiceVisual face={7 as 1} />);
    const cube = container.firstElementChild as HTMLElement;
    expect(cube.style.transform).toBe('rotateX(0deg) rotateY(0deg)');
    expect(errorSpy).toHaveBeenCalledTimes(1);
    // Structured log: parse the JSON payload to assert key fields.
    const payload = JSON.parse(errorSpy.mock.calls[0][0] as string);
    expect(payload).toMatchObject({ action: 'DiceVisual', error: 'invalid_face', face: 7 });
  });
});

describe('DiceVisual — dot layouts per face value', () => {
  // Each face renders all 6 face wrappers inside the cube; per face the inner
  // DiceFace has dot count === face value. We assert by counting rounded dots
  // inside the cube DOM. Since all 6 faces of the cube render, total dots is
  // 1+2+3+4+5+6 = 21 regardless of which face is "shown" to the viewer.
  it('DV.7 — every render contains the full set of 21 dots across the 6 faces', () => {
    const { container } = render(<DiceVisual face={1} />);
    // Dots use class "absolute rounded-full" — match both classes simultaneously.
    const dots = container.querySelectorAll('.rounded-full.absolute');
    expect(dots.length).toBe(21);
  });
});
