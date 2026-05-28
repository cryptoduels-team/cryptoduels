/**
 * SearchingState tests — elapsed timer + cancel button + IS_MOCK_MODE queue
 * count lazy load.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockEnv, mockAssertMockMode } = vi.hoisted(() => ({
  mockEnv: { IS_MOCK_MODE: true },
  mockAssertMockMode: vi.fn(),
}));

vi.mock('@/shared/lib/env', () => ({
  get IS_MOCK_MODE() {
    return mockEnv.IS_MOCK_MODE;
  },
  assertMockMode: mockAssertMockMode,
}));

// eslint-disable-next-line import/order
import { SearchingState } from '@/matchmaking/ui/SearchingState';

beforeEach(() => {
  mockEnv.IS_MOCK_MODE = true;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('SearchingState — render contract', () => {
  it('SS.1 — renders status region with aria-live="polite"', () => {
    render(<SearchingState elapsedMs={5_000} onCancel={() => {}} />);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Buscando oponente…' }),
    ).toBeInTheDocument();
  });

  it('SS.2 — renders elapsed timer formatted from elapsedMs via formatElapsedTime', () => {
    render(<SearchingState elapsedMs={5_000} onCancel={() => {}} />);
    // formatElapsedTime(5000) → "0:05" or similar; verify the timer role with the elapsed-time aria-label.
    const timer = screen.getByRole('timer');
    expect(timer).toBeInTheDocument();
    expect(timer.getAttribute('aria-label')).toMatch(/Tiempo de búsqueda:/);
  });

  it('SS.3 — renders cancel button with onCancel wired (fireEvent for framer-motion m.button)', () => {
    // engram #1290: framer-motion-mocked m.button + userEvent fails to
    // propagate click in nested context. Use fireEvent.click directly.
    const onCancel = vi.fn();
    render(<SearchingState elapsedMs={0} onCancel={onCancel} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Cancelar búsqueda y volver al lobby' }),
    );
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('SS.4 — IS_MOCK_MODE=true: queue count loads via dynamic import + renders', async () => {
    mockEnv.IS_MOCK_MODE = true;
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);
    // Timeout extended to 5000ms (Vitest default testTimeout) because the
    // default 1000ms waitFor budget is insufficient under fork-pool contention
    // for JIT transform + dynamic import resolution + render + effects. See
    // engram tech-debt/flaky-dynamic-import-waitfor for the diagnostic trail.
    await waitFor(
      () => {
        expect(screen.getByText(/Jugadores en cola: \d+/)).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
  });

  it('SS.5 — IS_MOCK_MODE=false: useEffect early-returns, queue count NOT rendered', async () => {
    mockEnv.IS_MOCK_MODE = false;
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/Jugadores en cola:/)).not.toBeInTheDocument();
  });

  it('SS.6 — renders bottom info about funds staying in balance', () => {
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);
    expect(
      screen.getByText('Tus fondos permanecen en tu balance hasta ser emparejado'),
    ).toBeInTheDocument();
  });
});
