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

  it('SS.2 — Center zone: chip "BUSCANDO RIVAL" with correct styling', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={0} onCancel={() => {}} />);

    // Chip text
    expect(screen.getByText('Buscando rival')).toBeInTheDocument();
    // Outer pill container has rounded-full class (the text span is inner)
    const chipText = screen.getByText('Buscando rival');
    const pill = chipText.closest('span')?.parentElement;
    expect(pill?.className).toContain('rounded-full');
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

  it('SS.5 — Center zone: Arena with VS circles and countdown timer', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => statsResponse(0)),
    );
    render(<SearchingState elapsedMs={5_000} onCancel={() => {}} />);

    // Timer role
    const timer = screen.getByRole('timer');
    expect(timer).toBeInTheDocument();
    // VS text
    expect(screen.getByText('VS')).toBeInTheDocument();
    // "Tú" label (the small label below the player circle, not the circle content)
    expect(screen.getAllByText('Tú').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Buscando…')).toBeInTheDocument();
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
