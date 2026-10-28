/**
 * SearchingState — the searching screen from the master design (frame 02).
 *
 * The rules this pins, in risk order:
 *   1. The queue figure comes from the live stats endpoint and is a real
 *      measurement; when the endpoint is unavailable the screen keeps working
 *      without a number instead of showing a placeholder.
 *   2. The clock is fed from elapsedMs and announces itself to assistive tech.
 *   3. The screen says what is true: nothing is charged until there is a rival.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SearchingState } from '@/matchmaking/ui/SearchingState';

function statsResponse(queued: number) {
  return new Response(
    JSON.stringify({
      timestamp: Date.now(),
      stats: { activeDuels: 3, queued, escrowUsdc: 10, resolvedToday: 2, avgResolutionMs: 8400 },
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SearchingState — render contract', () => {
  it('SS.1 — announces the search and renders the frame 02 headline', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={5_000} onCancel={() => {}} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Buscando rival…' })).toBeInTheDocument();
    expect(screen.getByText('Cola única · VRF')).toBeInTheDocument();
  });

  it('SS.2 — renders the elapsed timer with its accessible label', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={5_000} onCancel={() => {}} />);

    const timer = screen.getByRole('timer');
    expect(timer).toBeInTheDocument();
    expect(timer.getAttribute('aria-label')).toMatch(/Tiempo de búsqueda:/);
  });

  it('SS.3 — the cancel button reports the cancel', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    const onCancel = vi.fn();
    render(<SearchingState elapsedMs={0} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar búsqueda y volver al lobby' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('SS.4 — shows the live queue size from the stats endpoint', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(23)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    await waitFor(() => {
      expect(screen.getByText('23 jugadores en cola')).toBeInTheDocument();
    });
  });

  it('SS.5 — singularizes a queue of one', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(1)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    await waitFor(() => {
      expect(screen.getByText('1 jugador en cola')).toBeInTheDocument();
    });
  });

  it('SS.6 — survives an unavailable stats endpoint without inventing a number', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'unavailable' }), { status: 503 })),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(/jugadores? en cola/)).toBeNull();
    // The search itself keeps working.
    expect(screen.getByRole('timer')).toBeInTheDocument();
  });

  it('SS.7 — rejects a malformed queue value instead of rendering it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ timestamp: 1, stats: { queued: '23' } }), {
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(/en cola/)).toBeNull();
  });

  it('SS.8 — says nothing is charged until there is a rival', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    expect(
      screen.getByText('Cancelar no cuesta nada. Tu saldo solo se bloquea cuando hay rival.'),
    ).toBeInTheDocument();
  });

  it('SS.9 — shows the search window counting down from the budget', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={7_000} onCancel={() => {}} budgetSeconds={30} />);

    expect(screen.getByText('23 s de 30 s')).toBeInTheDocument();
  });

  it('SS.10 — lists the three guarantees the frame names', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    expect(screen.getByText('Bote en escrow on-chain')).toBeInTheDocument();
    expect(screen.getByText('Juego asignado al azar')).toBeInTheDocument();
    expect(screen.getByText('Resultado verificable por VRF')).toBeInTheDocument();
  });
});
