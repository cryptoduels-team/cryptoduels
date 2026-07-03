import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';

let mockReset = vi.fn();

vi.mock('@tanstack/react-query', () => ({
  QueryErrorResetBoundary: ({
    children,
  }: {
    children: (props: { reset: () => void }) => ReactNode;
  }) => children({ reset: mockReset }),
}));

vi.mock('next/error', () => ({
  unstable_catchError: (fn: React.FC) => fn,
}));

const { QueryErrorFallback, QueryBoundary } = await import('./query-error-boundary.js');

describe('QueryErrorFallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReset = vi.fn();
  });

  it('renders default error message', () => {
    render(
      QueryErrorFallback(
        {},
        { unstable_retry: vi.fn() } as never,
      ),
    );
    expect(screen.getByText('Error cargando datos')).toBeInTheDocument();
  });

  it('renders custom title when provided', () => {
    render(
      QueryErrorFallback(
        { title: 'Error al cargar el duelo' },
        { unstable_retry: vi.fn() } as never,
      ),
    );
    expect(screen.getByText('Error al cargar el duelo')).toBeInTheDocument();
  });

  it('renders alert role and Reintentar button', () => {
    render(
      QueryErrorFallback({}, { unstable_retry: vi.fn() } as never),
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('calls reset and retry when Reintentar is clicked', async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    render(
      QueryErrorFallback({}, { unstable_retry: retry } as never),
    );
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(mockReset).toHaveBeenCalledTimes(1);
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

describe('QueryBoundary', () => {
  it('is exported as a component', () => {
    expect(QueryBoundary).toBeDefined();
    expect(typeof QueryBoundary).toBe('function');
  });
});
