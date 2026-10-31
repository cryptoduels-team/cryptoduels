/**
 * HistoryContent tests — top-level history page integrating filter, pagination,
 * data table, stats. Covers IS_MOCK_MODE branches, empty-state path, and the
 * filter/page state machine via fireEvent (integration pattern, engram #1290).
 */

import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoryContent } from '@/history/ui/HistoryContent';
import { makeQueryClient } from '@/shared/lib/query-client';

// useQuery needs a provider; retry:false settles failed queries immediately so
// tests exercise the terminal states deterministically.
function renderHistory(History: typeof HistoryContent = HistoryContent) {
  const queryClient = makeQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <History />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

/**
 * The component with the real IS_MOCK_MODE branch for the current env. Mock mode
 * lives in a module-level constant, so selecting the other branch means stubbing
 * the env and loading a fresh copy of the module — not toggling a fake.
 */
async function loadHistoryContent(mockMode: boolean) {
  vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', String(mockMode));
  vi.resetModules();
  const mod = await import('@/history/ui/HistoryContent');
  return mod.HistoryContent;
}

describe('HistoryContent — IS_MOCK_MODE branch', () => {
  it('HC.1 — IS_MOCK_MODE=false: initial data.loaded=true (from initializer), returns null when duels is empty array', async () => {
    // !IS_MOCK_MODE → loaded=true at initial state, duels=[] → HistoryEmptyState
    const History = await loadHistoryContent(false);
    renderHistory(History);
    // Outside mock mode the query hits the worker API, absent in unit tests:
    // the query settles into an error state and the page shows the visible
    // empty state (never a blank screen).
    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { level: 1, name: 'Historial de duelos' }),
        ).toBeInTheDocument();
        expect(screen.getByRole('status', { name: 'Sin duelos todavía' })).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
  });

  it('HC.2 — IS_MOCK_MODE=true: dynamic import of mock-duels resolves, table renders', async () => {
    const History = await loadHistoryContent(true);
    renderHistory(History);
    // Wait for the dynamic import to resolve. The data-table renders the
    // verified-on-chain caption once duels are loaded. Timeout extended to
    // 5000ms (Vitest default testTimeout) because the default 1000ms waitFor
    // budget is insufficient under fork-pool contention for JIT transform +
    // dynamic import resolution + render + effects. See engram tech-debt
    // /flaky-dynamic-import-waitfor for the diagnostic trail.
    await waitFor(
      () => {
        expect(screen.getByText('Todos los resultados verificados on-chain')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
  });
});

describe('HistoryContent — integration with FilterBar', () => {
  it('HC.3 — filter "Victorias": only winning duels remain in the visible rows', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(screen.getByText('Todos los resultados verificados on-chain')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Victorias' }));
    // Result cells with "Derrota" should NOT exist after the wins filter.
    expect(screen.queryByText('Derrota')).not.toBeInTheDocument();
  });

  it('HC.4 — filter "Derrotas": only losing duels remain', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(screen.getByText('Todos los resultados verificados on-chain')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Derrotas' }));
    expect(screen.queryByText('Victoria')).not.toBeInTheDocument();
  });
});

describe('HistoryContent — Pagination integration', () => {
  it('HC.5 — Pagination nav renders when filtered.length > PAGE_SIZE', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(screen.getByText('Todos los resultados verificados on-chain')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    // MOCK_DUELS has > PAGE_SIZE (10) entries for the "all" filter; pagination
    // nav should render.
    expect(screen.getByRole('navigation', { name: 'Paginación' })).toBeInTheDocument();
  });

  it('HC.6 — clicking "Página siguiente" updates the displayed range', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(screen.getByText('Todos los resultados verificados on-chain')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    const initialLabel = screen.getByText(/Mostrando 1–/);
    expect(initialLabel).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    // After click, the label updates to a new range starting > 1.
    await waitFor(() => {
      const updatedLabel = screen.queryByText(/Mostrando 1–/);
      expect(updatedLabel).not.toBeInTheDocument();
    });
  });
});

describe('HistoryContent — heading + stats', () => {
  it('HC.7 — heading and stats region render once duels load', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(screen.getByText('Todos los resultados verificados on-chain')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Historial de duelos' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Estadísticas de duelos' })).toBeInTheDocument();
  });
});

// === WCAG 4.1.3: aria-busy on loading state ===

describe('HistoryContent — aria-busy on loading', () => {
  it('HC.8 — IS_MOCK_MODE=true: component returns null during loading (no aria-busy needed on null)', async () => {
    // HistoryContent returns null while data.loaded=false. Since there's no
    // rendered DOM, aria-busy is not applicable. This test documents the
    // current behavior and serves as a regression guard — if someone changes
    // the loading state to render a skeleton, they should add aria-busy="true".
    const { container } = renderHistory();
    expect(container.innerHTML).toBe('');
  });

  it('HC.9 — IS_MOCK_MODE=false: loaded container has no aria-busy after load completes', async () => {
    const History = await loadHistoryContent(false);
    renderHistory(History);
    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { level: 1, name: 'Historial de duelos' }),
        ).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    // After loading completes, the main wrapper should not have aria-busy="true"
    const heading = screen.getByRole('heading', { level: 1, name: 'Historial de duelos' });
    const wrapper = heading.closest('div')?.parentElement;
    expect(wrapper).toBeTruthy();
    expect(wrapper).not.toHaveAttribute('aria-busy', 'true');
  });
});
