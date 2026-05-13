/**
 * PongCanvas tests — thin framer-motion wrapper around a canvas element.
 * The framer-motion alias mock collapses m.canvas to a plain <canvas>.
 */

import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import { PongCanvas } from '@/games/pong/PongCanvas';

describe('PongCanvas', () => {
  it('PC.1 — renders an accessible canvas with aria-label "Campo de Pong"', () => {
    render(<PongCanvas canvasRef={createRef<HTMLCanvasElement>()} />);
    expect(screen.getByLabelText('Campo de Pong')).toBeInTheDocument();
  });

  it('PC.2 — forwards ref to the underlying canvas element', () => {
    const ref = createRef<HTMLCanvasElement>();
    render(<PongCanvas canvasRef={ref} />);
    expect(ref.current).toBeInstanceOf(HTMLCanvasElement);
  });

  it('PC.3 — applies cursor-none + touch-none + rounded-lg classes', () => {
    render(<PongCanvas canvasRef={createRef<HTMLCanvasElement>()} />);
    const canvas = screen.getByLabelText('Campo de Pong');
    expect(canvas.className).toContain('cursor-none');
    expect(canvas.className).toContain('touch-none');
    expect(canvas.className).toContain('rounded-lg');
  });
});
