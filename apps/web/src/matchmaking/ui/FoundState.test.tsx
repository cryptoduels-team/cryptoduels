/**
 * FoundState tests — "Opponent found" composition matching frame 03:
 *   Body (vertical, gap 18, padding [24,64], justify center, align center, height fill)
 *   ├── Chip "RIVAL ENCONTRADO" (height 24, padding [0,9], $r-pill, success tint)
 *   ├── H1 "Rival encontrado." (fontSize 48, weight 800)
 *   ├── Sub (fontSize 11.5, text-muted) — dynamic: matchTimeS, tierLabel, potLabel
 *   ├── Ticket (w 700, $background-surface, $line-strong, $r-lg)
 *   ├── CTAs (gap 10)
 *   └── Note (fontSize 10.5, text-muted)
 *
 * No invented data (§S5): matchTimeS, tierLabel, potLabel omitted when unknown.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FoundState } from '@/matchmaking/ui/FoundState';

// Game type 0 = COIN_FLIP (VRF), 4 = PONG (skill), 3 = CHESS (skill)
const VRF_GAME_ID = 0;
const SKILL_GAME_ID = 4;

describe('FoundState — frame 03 composition', () => {
  it('FS.1 — Chip: "RIVAL ENCONTRADO" with green dot and pill shape', () => {
    render(<FoundState countdown={3} />);

    // The chip text is inside an inner span; the outer container is the pill
    expect(screen.getByText('Rival encontrado')).toBeInTheDocument();
    // Outer pill container has rounded-full and success bg
    const pill = screen.getByText('Rival encontrado').closest('span')?.parentElement;
    expect(pill?.className).toContain('rounded-full');
    expect(pill?.className).toContain('bg-[rgba(61,220,151,0.08)]');
  });

  it('FS.2 — H1: "Rival encontrado." at fontSize 48', () => {
    render(<FoundState countdown={3} />);

    const h1 = screen.getByRole('heading', { level: 2, name: 'Rival encontrado.' });
    expect(h1).toBeInTheDocument();
    expect(h1.className).toContain('text-[48px]');
  });

  it('FS.3 — Sub: dynamic data rendered when provided', () => {
    render(<FoundState countdown={3} matchTimeS={7.2} tierLabel="tier $5" potLabel="10,00 USDC" />);

    expect(
      screen.getByText('Emparejado en 7,2 s · tier $5 · 10,00 USDC bloqueado en el contrato'),
    ).toBeInTheDocument();
  });

  it('FS.4 — Sub: omitted when all values are unknown (§S5)', () => {
    const { container } = render(<FoundState countdown={3} />);
    // No sub paragraph should be present
    const sub = container.querySelector('.font-body.text-\\[11\\.5px\\]');
    expect(sub).toBeNull();
  });

  it('FS.5 — Ticket: 700px wide signature object', () => {
    const { container } = render(<FoundState countdown={3} gameName="Dados" />);

    // The ticket section should have width 700px
    const ticket = container.querySelector('[aria-label="Ticket del duelo"]');
    expect(ticket).toBeInTheDocument();
    expect(ticket?.className).toContain('w-[700px]');
  });

  it('FS.6 — Ticket: game name rendered inside', () => {
    const { container } = render(<FoundState countdown={3} gameName="Dados" />);

    // Game name appears in the ticket header (uppercase, small)
    const ticket = container.querySelector('[aria-label="Ticket del duelo"]');
    expect(ticket).toBeInTheDocument();
    expect(ticket?.textContent).toContain('Dados');
  });

  it('FS.7 — CTAs: primary + ghost buttons rendered', () => {
    const onEnter = vi.fn();
    render(<FoundState countdown={3} onEnter={onEnter} />);

    const enterBtn = screen.getByRole('button', { name: 'Entrar al duelo' });
    expect(enterBtn).toBeInTheDocument();

    fireEvent.click(enterBtn);
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  it('FS.8 — Note: static copy about Ronin existence', () => {
    render(<FoundState countdown={3} />);

    expect(
      screen.getByText(
        'El duelo ya existe en Ronin. Si no entras, se resuelve igualmente cuando llega el VRF.',
      ),
    ).toBeInTheDocument();
  });

  it('FS.9 — Countdown: reflected in aria-label and visible text', () => {
    const { rerender } = render(<FoundState countdown={3} />);

    expect(
      screen.getByRole('status', { name: 'El duelo comienza en 3 segundos' }),
    ).toBeInTheDocument();

    rerender(<FoundState countdown={1} />);
    expect(
      screen.getByRole('status', { name: 'El duelo comienza en 1 segundos' }),
    ).toBeInTheDocument();
  });

  it('FS.10 — VRF game (gameId=0): renders the on-chain VRF status text', () => {
    render(<FoundState countdown={3} gameId={VRF_GAME_ID} />);
    expect(screen.getByText('VRF generando resultado on-chain…')).toBeInTheDocument();
  });

  it('FS.11 — no gameId (undefined): defaults to VRF copy for backwards compat', () => {
    render(<FoundState countdown={3} />);
    expect(screen.getByText('VRF generando resultado on-chain…')).toBeInTheDocument();
  });

  it('FS.12 — Skill game (gameId=4/Pong): neutral status text, no VRF', () => {
    render(<FoundState countdown={3} gameId={SKILL_GAME_ID} />);
    expect(screen.getByText('Preparando duelo…')).toBeInTheDocument();
    expect(screen.queryByText('VRF generando resultado on-chain…')).not.toBeInTheDocument();
  });

  it('FS.13 — No hex literals: uses CSS variables and Tailwind tokens', () => {
    const { container } = render(<FoundState countdown={3} />);
    const allElements = container.querySelectorAll('*');
    for (const el of allElements) {
      const style = el.getAttribute('style') ?? '';
      expect(style).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it('FS.14 — FoundCTAs: optional history link when onHistory and duelId provided', () => {
    const onHistory = vi.fn();
    render(
      <FoundState
        countdown={3}
        onEnter={() => {}}
        onHistory={onHistory}
        duelId="0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890"
      />,
    );

    const historyLink = screen.getByRole('link', { name: 'Ver el duelo on-chain' });
    expect(historyLink).toBeInTheDocument();
    // Since we mocked Link, fireEvent.click works on the anchor element.
    fireEvent.click(historyLink);
    expect(onHistory).toHaveBeenCalledTimes(1);
  });
});
