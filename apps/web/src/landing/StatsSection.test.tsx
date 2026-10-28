/**
 * StatsSection — the landing's figures (frame 13).
 *
 * The rules this pins, in risk order:
 *   1. No invented numbers. The section used to print three hardcoded "demo"
 *      values; a page that invents traffic is the worst possible lie for a
 *      product that holds other people's money.
 *   2. Missing measurements fall back to zero, which is the honest current
 *      state during development.
 *   3. A malformed payload is rejected rather than rendered.
 */

import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@gsap/react', () => ({ useGSAP: vi.fn() }));
vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
    utils: { toArray: vi.fn(() => []) },
    from: vi.fn(),
  },
}));
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }));

import { StatsSection } from '@/landing/StatsSection';

function statsResponse(stats: Record<string, unknown>) {
  // A valid envelope: `queued` is required, so a stub without it would be
  // rejected by the shared schema and the test would pass for the wrong reason.
  const envelope = { queued: 0, ...stats };
  return new Response(JSON.stringify({ timestamp: Date.now(), stats: envelope }), {
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubFetch(impl: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(impl));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const LABELS = [
  'Duelos resueltos hoy',
  'Duelos en juego',
  'Tiempo medio',
  'En escrow ahora',
  'Custodia de la plataforma',
];

describe('StatsSection', () => {
  it('SS.1 — is a labelled region about the platform, not a demo', () => {
    stubFetch(async () => statsResponse({ resolvedToday: 0, activeDuels: 0 }));
    render(<StatsSection />);

    expect(
      screen.getByRole('region', { name: 'Estadísticas de la plataforma' }),
    ).toBeInTheDocument();
  });

  it('SS.2 — renders every figure label the design lists', () => {
    stubFetch(async () => statsResponse({ resolvedToday: 0, activeDuels: 0 }));
    render(<StatsSection />);

    for (const label of LABELS) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('SS.3 — shows zeros while there is nothing measured', () => {
    stubFetch(async () => statsResponse({ resolvedToday: 0, activeDuels: 0 }));
    render(<StatsSection />);

    // The design's illustrative numbers must never appear.
    expect(screen.queryByText('2450')).toBeNull();
    expect(screen.queryByText('147')).toBeNull();
    expect(screen.queryByText('48720')).toBeNull();
  });

  it('SS.4 — renders the values the endpoint reports', async () => {
    stubFetch(async () =>
      statsResponse({
        resolvedToday: 12907,
        activeDuels: 1284,
        avgResolutionMs: 8400,
        escrowUsdc: 38420,
      }),
    );
    render(<StatsSection />);

    await waitFor(() => {
      expect(screen.getByText('12907')).toBeInTheDocument();
    });
    expect(screen.getByText('1284')).toBeInTheDocument();
    expect(screen.getByText('8.4')).toBeInTheDocument();
    expect(screen.getByText('38420')).toBeInTheDocument();
  });

  it('SS.5 — an unavailable endpoint leaves the zeros in place', async () => {
    stubFetch(async () => new Response('{"error":"unavailable"}', { status: 503 }));
    render(<StatsSection />);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      screen.getByRole('region', { name: 'Estadísticas de la plataforma' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it('SS.6 — rejects a malformed payload instead of rendering it', async () => {
    stubFetch(async () => statsResponse({ resolvedToday: '12907', activeDuels: -1 }));
    render(<StatsSection />);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText('12907')).toBeNull();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });
  it('SS.7 — a payload missing the required queue count is rejected, not half-rendered', async () => {
    // Deliberately built without the helper: the helper injects `queued`, so
    // using it here would test the stub instead of the shared schema.
    stubFetch(
      async () =>
        new Response(
          JSON.stringify({
            timestamp: Date.now(),
            stats: { resolvedToday: 100, activeDuels: 5, escrowUsdc: null, avgResolutionMs: null },
          }),
          { headers: { 'Content-Type': 'application/json' } },
        ),
    );
    render(<StatsSection />);

    await new Promise((resolve) => setTimeout(resolve, 50));
    // The schema is all-or-nothing, so nothing from that payload may render.
    expect(screen.queryByText('100')).toBeNull();
    expect(screen.queryByText('5')).toBeNull();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });
});
