/**
 * RouteError tests — Next.js error boundary view. Renders error message,
 * optional digest, and a reset button that invokes the reset callback.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RouteError } from '@/shared/ui/RouteError';

describe('RouteError', () => {
  it('RE.1 — renders heading + alert role with aria-live="assertive"', () => {
    const reset = vi.fn();
    const error = new Error('boom');
    render(<RouteError error={error} reset={reset} />);
    expect(screen.getByRole('alert')).toHaveAttribute('aria-live', 'assertive');
    expect(screen.getByRole('heading', { level: 2, name: 'Algo salió mal' })).toBeInTheDocument();
  });

  it('RE.2 — error WITHOUT digest: renders generic message (no ref)', () => {
    const reset = vi.fn();
    const error = new Error('boom');
    render(<RouteError error={error} reset={reset} />);
    expect(screen.getByText('Se produjo un error inesperado')).toBeInTheDocument();
    expect(screen.queryByText(/ref:/)).not.toBeInTheDocument();
  });

  it('RE.3 — error WITH digest: renders "(ref: <digest>)" suffix', () => {
    const reset = vi.fn();
    const error: Error & { digest?: string } = Object.assign(new Error('boom'), {
      digest: 'abc-123',
    });
    render(<RouteError error={error} reset={reset} />);
    expect(screen.getByText('Se produjo un error inesperado (ref: abc-123)')).toBeInTheDocument();
  });

  it('RE.4 — reset button click invokes reset callback', async () => {
    const reset = vi.fn();
    const error = new Error('boom');
    render(<RouteError error={error} reset={reset} />);
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
