/**
 * HistoryContent tests — top-level history page integrating the frame 10
 * composition: head, stats, filter bar (search + segment), HistoryTable, footer.
 * Covers IS_MOCK_MODE branches, empty-state path, and the filter state machine.
 */

import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoryContent } from '@/history/ui/HistoryContent';
import { makeQueryClient } from '@/shared/lib/query-client';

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

async function loadHistoryContent(mockMode: boolean) {
  vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', String(mockMode));
  vi.resetModules();
  const mod = await import('@/history/ui/HistoryContent');
  return mod.HistoryContent;
}

describe('HistoryContent — IS_MOCK_MODE branch', () => {
  it('HC.1 — IS_MOCK_MODE=false: loaded container shows h1 + empty state', async () => {
    const History = await loadHistoryContent(false);
    renderHistory(History);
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

  it('HC.2 — IS_MOCK_MODE=true: data renders (table region visible)', async () => {
    const History = await loadHistoryContent(true);
    renderHistory(History);
    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { name: 'Cada duelo, comprobable.' }),
        ).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    // The HistoryTable renders a `region` with aria-label "Tabla de historial".
    expect(screen.getByRole('region', { name: 'Tabla de historial' })).toBeInTheDocument();
  });
});

describe('HistoryContent — integration with segment filter', () => {
  it('HC.3 — filter "Ganados": only winning duels remain in the visible rows', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { name: 'Cada duelo, comprobable.' }),
        ).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ganados' }));
    // Result cells with "Perdiste" should NOT exist after the wins filter.
    expect(screen.queryByText('Perdiste')).not.toBeInTheDocument();
  });

  it('HC.4 — filter "Perdidos": only losing duels remain', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { name: 'Cada duelo, comprobable.' }),
        ).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Perdidos' }));
    expect(screen.queryByText('Ganaste')).not.toBeInTheDocument();
  });
});

describe('HistoryContent — search', () => {
  it('HC.5 — filtering by tx/rival in search input narrows results', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { name: 'Cada duelo, comprobable.' }),
        ).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    // Type a substring that matches one opponentShort (e.g. "B2e1").
    const searchInput = screen.getByRole('textbox', { name: 'Buscar por tx o rival' });
    fireEvent.change(searchInput, { target: { value: 'B2e1' } });
    // Should still show the "B2e1" opponent.
    expect(screen.getByText('0xB2e1...4c7D')).toBeInTheDocument();
    // Should NOT show an opponent that doesn't match.
    expect(screen.queryByText('0x91aF...2e8B')).not.toBeInTheDocument();
  });

  it('HC.6 — empty search shows all filtered rows', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { name: 'Cada duelo, comprobable.' }),
        ).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    // Clear search to see all rows.
    const searchInput = screen.getByRole('textbox', { name: 'Buscar por tx o rival' });
    fireEvent.change(searchInput, { target: { value: '' } });
    // Multiple opponents should be visible.
    expect(screen.getByText('0xB2e1...4c7D')).toBeInTheDocument();
    expect(screen.getByText('0x91aF...2e8B')).toBeInTheDocument();
  });
});

describe('HistoryContent — heading + stats', () => {
  it('HC.7 — page heading and stats region render once duels load', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { name: 'Cada duelo, comprobable.' }),
        ).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    // The stats region is always rendered when duels exist.
    expect(screen.getByRole('region', { name: 'Estadísticas de duelos' })).toBeInTheDocument();
  });
});

describe('HistoryContent — export button', () => {
  it('HC.8 — export CSV button exists with correct aria-label', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { name: 'Cada duelo, comprobable.' }),
        ).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    const btn = screen.getByRole('button', {
      name: 'Exportar historial a CSV',
    });
    expect(btn).toBeInTheDocument();
  });
});

describe('HistoryContent — load more footer', () => {
  it('HC.9 — table footer shows "virtualizado, no paginado"', async () => {
    renderHistory();
    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { name: 'Cada duelo, comprobable.' }),
        ).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
    // The footer text from the HistoryTable.
    expect(screen.getByText(/virtualizado, no paginado/)).toBeInTheDocument();
  });
});

describe('HistoryContent — loading state', () => {
  it('HC.10 — IS_MOCK_MODE=true: component returns null during loading (no aria-busy needed on null)', async () => {
    const { container } = renderHistory();
    expect(container.innerHTML).toBe('');
  });

  it('HC.11 — IS_MOCK_MODE=false: loaded container has no aria-busy after load completes', async () => {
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
    const heading = screen.getByRole('heading', { level: 1, name: 'Historial de duelos' });
    const wrapper = heading.closest('div')?.parentElement;
    expect(wrapper).toBeTruthy();
    expect(wrapper).not.toHaveAttribute('aria-busy', 'true');
  });
});
