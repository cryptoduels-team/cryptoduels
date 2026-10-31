/**
 * SearchingState — the searching screen from the master design (frame 02).
 *
 * Composition contract (frame 02):
 *   Body (vertical, padding [20,64,24,64], align center, height fill)
 *   ├── Top Row    (row, justify space-between, align center) → Back + Tier Tag
 *   ├── Center     (vertical, gap 16, height fill, justify center, align center)
 *   │   ├── Chip "BUSCANDO RIVAL" (height 24, padding [0,9], $r-pill)
 *   │   ├── H1 "Buscando rival…" (fontSize 46, weight 800)
 *   │   ├── Sub
 *   │   ├── Arena (PlayerVsPlayer placeholder + timer)
 *   │   ├── CTAs
 *   │   └── Note
 *   └── Trust Strip (row, gap 48, padding [14,0,0,0], justify center, top border)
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

// UseRnsNameForAddress must be mocked before SearchingState is imported,
// because the hook calls tanto-widget → wagmi → useConfig, which needs
// WagmiProvider in tests.
vi.mock('@/wallet/hooks/useRnsNameForAddress', () => ({
  useRnsNameForAddress: () => ({ data: undefined, isLoading: false }),
}));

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

describe('SearchingState — frame 02 composition', () => {
  it('SS.1 — Top Row: back button and tier badge rendered', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={5_000} onCancel={() => {}} tierLabel="Tier $5" />);

    // Back button
    expect(screen.getByRole('link', { name: /Volver a la arena/i })).toBeInTheDocument();
    // Tier badge
    expect(screen.getByText('Tier $5')).toBeInTheDocument();
  });

  it('SS.1b — CTA row: cancel + change-tier buttons rendered', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    const onCancel = vi.fn();
    render(<SearchingState elapsedMs={0} onCancel={onCancel} />);

    expect(screen.getByRole('button', { name: 'Cambiar de tier' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Cancelar búsqueda y volver al lobby' }),
    ).toBeInTheDocument();
  });

  it('SS.2 — Center zone: headline "Buscando rival…"', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    // The chip wrapper was removed (L6): text lives in the H1 heading now.
    expect(screen.getByRole('heading', { level: 1, name: 'Buscando rival…' })).toBeInTheDocument();
  });

  it('SS.3 — Center zone: H1 headline "Buscando rival…"', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={5_000} onCancel={() => {}} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Buscando rival…' })).toBeInTheDocument();
  });

  it('SS.4 — Center zone: Sub text about matching', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={5_000} onCancel={() => {}} />);

    expect(
      screen.getByText(
        'Cuando aparezca alguien del mismo tier, el duelo se crea y el bote queda bloqueado.',
      ),
    ).toBeInTheDocument();
  });

  it('SS.5 — Center zone: Arena with VS, player pod and opponent slot', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(
      <SearchingState
        elapsedMs={5_000}
        onCancel={() => {}}
        playerAddress="0xabcdef0123456789abcdef0123456789abcdef01"
        stakedAmount="5,00"
        tierLabel="Tier 1"
      />,
    );

    // Timer role
    const timer = screen.getByRole('timer');
    expect(timer).toBeInTheDocument();
    // VS text
    expect(screen.getByText('VS')).toBeInTheDocument();
    // "TÚ" chip inside the player pod
    expect(screen.getByText('TÚ')).toBeInTheDocument();
    // Opponent slot label
    expect(screen.getByText('Buscando oponente')).toBeInTheDocument();
  });

  it('SS.6 — Center zone: Cancel CTA button', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    const onCancel = vi.fn();
    render(<SearchingState elapsedMs={0} onCancel={onCancel} />);

    const btn = screen.getByRole('button', { name: 'Cancelar búsqueda y volver al lobby' });
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('SS.7 — Center zone: Note about no cost', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    expect(
      screen.getByText('Cancelar no cuesta nada. Tu saldo solo se bloquea cuando hay rival.'),
    ).toBeInTheDocument();
  });

  it('SS.9 — the tier-change CTA also leaves the search through onCancel', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    const onCancel = vi.fn();
    render(<SearchingState elapsedMs={0} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar de tier' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('SS.8 — Trust Strip: three guarantee items with top border', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    expect(screen.getByText('Bote en escrow on-chain')).toBeInTheDocument();
    expect(screen.getByText('Juego asignado al azar')).toBeInTheDocument();
    expect(screen.getByText('Resultado verificable por VRF')).toBeInTheDocument();

    // Trust Strip is the container div holding all three items
    // Get the parent of the first trust item
    const trustItem = screen.getByText('Bote en escrow on-chain');
    // Walk up to find the trust strip div (has border-top)
    let el: HTMLElement | null = trustItem.parentElement;
    while (el && el.style.borderTop === '') {
      el = el.parentElement;
    }
    // The trust strip should have the border-top style
    expect(el?.style.borderTop).toContain('solid');
  });

  it('SS.9 — Queue size: shows live number from stats endpoint when available', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(23)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    await waitFor(() => {
      expect(screen.getByText('23 jugadores en cola')).toBeInTheDocument();
    });
  });

  it('SS.10 — Queue size: singularizes for one player', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(1)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    await waitFor(() => {
      expect(screen.getByText('1 jugador en cola')).toBeInTheDocument();
    });
  });

  it('SS.11 — Omit-when-unknown: queue size not rendered when stats unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'unavailable' }), { status: 503 })),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(/jugadores? en cola/)).toBeNull();
    // The search itself keeps working.
    expect(screen.getByRole('heading', { level: 1, name: 'Buscando rival…' })).toBeInTheDocument();
  });

  it('SS.12 — Omit-when-unknown: rejects malformed queue value', async () => {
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

  // ────────────────────────────────────────────────────────────────────
  // Delta frame-02: eyebrow, player pod, timer format, opponent label
  // ────────────────────────────────────────────────────────────────────

  it('SS.14 — Eyebrow: "BUSCANDO RIVAL" chip rendered before H1', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    // The eyebrow text must be in the DOM (it sits between Top Row and H1).
    expect(screen.getByText('BUSCANDO RIVAL')).toBeInTheDocument();
  });

  it('SS.15 — Player pod: shows truncated address when address prop is provided', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(
      <SearchingState
        elapsedMs={0}
        onCancel={() => {}}
        playerAddress="0x7f3a0c48e7b1249d3e1d48f6a4b8c7d9e0f1a91c"
      />,
    );

    expect(screen.getByText('0x7f3a…a91c')).toBeInTheDocument();
  });

  it('SS.15b — Player pod: no invented name when playerName prop is absent', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(
      <SearchingState
        elapsedMs={0}
        onCancel={() => {}}
        playerAddress="0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef"
      />,
    );

    // We provide an address but no name — no invented / fabricated name may
    // appear in the player pod. Assert that a plausible fake name is absent
    // while the truncated address IS present (the fallback when no name).
    expect(screen.queryByText('Jugador 0xdead')).not.toBeInTheDocument();
    // The truncated address should be the fallback.
    expect(screen.getByText('0xdead…beef')).toBeInTheDocument();
  });

  it('SS.16 — Timer: mm:ss format + "de N s" budget line', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    // 7 s elapsed → "00:07" and budget line "de 30 s"
    render(<SearchingState elapsedMs={7_000} onCancel={() => {}} budgetSeconds={30} />);

    expect(screen.getByText('00:07')).toBeInTheDocument();
    expect(screen.getByText('de 30 s')).toBeInTheDocument();
  });

  it('SS.17 — Opponent pod: "Buscando oponente" text rendered', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    expect(screen.getByText('Buscando oponente')).toBeInTheDocument();
  });

  it('SS.13 — No hex literals: uses CSS variables and Tailwind tokens', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    const { container } = render(<SearchingState elapsedMs={0} onCancel={() => {}} />);
    // Check that no raw hex color literals appear in className or style
    const allElements = container.querySelectorAll('*');
    for (const el of allElements) {
      const style = el.getAttribute('style') ?? '';
      expect(style).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});
