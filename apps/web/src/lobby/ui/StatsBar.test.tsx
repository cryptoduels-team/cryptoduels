/**
 * StatsBar tests — footer with mock stats loaded lazily via dynamic import
 * gated by IS_MOCK_MODE. Tests cover:
 *  - !IS_MOCK_MODE: useEffect early-returns, stats stays null, renders nothing
 *  - IS_MOCK_MODE: stats load from mock-lobby module, footer renders with
 *    record, earnings, demo indicator, VRF badge
 *  - Loading-state: before stats resolve, render returns null
 */

import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StatsBar } from '@/lobby/ui/StatsBar';
import { importWithMockMode, resetMockMode } from '@/test/mock-mode';

afterEach(() => {
  vi.clearAllMocks();
  resetMockMode();
});

/** StatsBar bound to the real IS_MOCK_MODE branch for the given env. */
async function loadStatsBar(mockMode: boolean) {
  const mod = await importWithMockMode<{ StatsBar: typeof StatsBar }>(
    '@/lobby/ui/StatsBar',
    mockMode,
  );
  return mod.StatsBar;
}

describe('StatsBar — IS_MOCK_MODE gate', () => {
  it('SBR.1 — IS_MOCK_MODE=false: useEffect early-returns, footer NOT rendered (stats stays null)', async () => {
    const LiveStatsBar = await loadStatsBar(false);
    const { container } = render(<LiveStatsBar />);

    // The synchronous assertion is not enough: with mock mode ON the component is
    // also empty on first paint, because the stats arrive from a dynamic import.
    // What separates the two branches is that the live one stays empty forever.
    expect(container.firstChild).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  });

  it('SBR.2 — IS_MOCK_MODE=true: footer renders with mock stats after async import resolves', async () => {
    const MockStatsBar = await loadStatsBar(true);
    render(<MockStatsBar />);

    // mock-lobby is dynamically imported in useEffect; wait for the footer.
    // Timeout extended to 5000ms (Vitest default testTimeout) because the
    // default 1000ms waitFor budget is insufficient under fork-pool contention
    // for JIT transform + dynamic import resolution + render + effects. See
    // engram tech-debt/flaky-dynamic-import-waitfor for the diagnostic trail.
    const footer = await waitFor(() => screen.getByRole('contentinfo'), { timeout: 5000 });
    expect(footer).toBeInTheDocument();
  });
});

describe('StatsBar — rendered content (mock mode)', () => {
  // findByText default timeout is 1000ms — same vulnerability as waitFor above.
  // Each call below relies on the dynamic import of mock-lobby resolving first,
  // so we pass an explicit 5000ms timeout to match the Vitest testTimeout budget.
  it('SBR.3 — renders record wins/losses with mock values (12V / 8D)', async () => {
    render(<StatsBar />);
    expect(await screen.findByText('12V', undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('8D')).toBeInTheDocument();
    expect(screen.getByText('Tu record:')).toBeInTheDocument();
  });

  it('SBR.4 — renders earnings via USDCAmount component', async () => {
    render(<StatsBar />);
    await screen.findByText('Tu record:', undefined, { timeout: 5000 });
    expect(screen.getByText('Total ganado:')).toBeInTheDocument();
  });

  it('SBR.5 — renders demo indicator (role=status with aria-label "Datos de demostración")', async () => {
    render(<StatsBar />);
    await screen.findByText('Tu record:', undefined, { timeout: 5000 });
    expect(screen.getByRole('status', { name: 'Datos de demostración' })).toBeInTheDocument();
  });

  it('SBR.6 — renders VRF verification badge (role=status with aria-label "Verificado por Ronin VRF")', async () => {
    render(<StatsBar />);
    await screen.findByText('Tu record:', undefined, { timeout: 5000 });
    expect(screen.getByRole('status', { name: 'Verificado por Ronin VRF' })).toBeInTheDocument();
  });
});
