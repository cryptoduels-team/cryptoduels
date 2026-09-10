/**
 * GameCard tests — radio-style game selector with three states:
 *   1. Default: onClick provided, !isComingSoon → renders as <button>, clickable
 *   2. Active: isActive=true → inline style sets accent border + bg
 *   3. ComingSoon: isComingSoon=true → renders as <div> (no onClick), pointer-events-none
 *
 * The Tag fork `onClick && !isComingSoon ? m.button : m.div` controls element
 * type. Tests exercise all 4 combinations of (onClick, isComingSoon).
 */

import { CoinVerticalIcon } from '@phosphor-icons/react/dist/ssr';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { GameCard } from '@/lobby/ui/GameCard';

describe('GameCard — render contract', () => {
  it('GC.1 — renders title, description, duration text fields', () => {
    render(
      <GameCard
        icon={CoinVerticalIcon}
        title="Cara o cruz"
        description="Resolución on-chain por VRF"
        duration="~10s"
      />,
    );
    expect(screen.getByText('Cara o cruz')).toBeInTheDocument();
    expect(screen.getByText('Resolución on-chain por VRF')).toBeInTheDocument();
    expect(screen.getByText('~10s')).toBeInTheDocument();
  });

  it('GC.2 — aria-label combines title + duration when NOT coming soon', () => {
    render(
      <GameCard icon={CoinVerticalIcon} title="Cara o cruz" description="desc" duration="~10s" />,
    );
    expect(screen.getByRole('radio', { name: 'Cara o cruz — ~10s' })).toBeInTheDocument();
  });

  it('GC.3 — aria-label uses "Próximamente" when isComingSoon=true', () => {
    render(
      <GameCard
        icon={CoinVerticalIcon}
        title="Cara o cruz"
        description="desc"
        duration="~10s"
        isComingSoon
      />,
    );
    expect(screen.getByRole('radio', { name: 'Cara o cruz — Próximamente' })).toBeInTheDocument();
  });
});

describe('GameCard — Tag fork (onClick + isComingSoon combinations)', () => {
  it('GC.4 — onClick provided AND !isComingSoon: rendered as <button>, click invokes onClick', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <GameCard
        icon={CoinVerticalIcon}
        title="Cara o cruz"
        description="desc"
        duration="~10s"
        onClick={onClick}
      />,
    );
    const radio = screen.getByRole('radio', { name: /Cara o cruz/ });
    expect(radio.tagName).toBe('BUTTON');
    await user.click(radio);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('GC.5 — no onClick provided: rendered as <div>, no click side effect possible', () => {
    render(
      <GameCard icon={CoinVerticalIcon} title="Cara o cruz" description="desc" duration="~10s" />,
    );
    const radio = screen.getByRole('radio', { name: /Cara o cruz/ });
    expect(radio.tagName).toBe('DIV');
  });

  it('GC.6 — onClick provided BUT isComingSoon=true: rendered as <div>, click does NOT invoke onClick', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <GameCard
        icon={CoinVerticalIcon}
        title="Cara o cruz"
        description="desc"
        duration="~10s"
        onClick={onClick}
        isComingSoon
      />,
    );
    const radio = screen.getByRole('radio');
    expect(radio.tagName).toBe('DIV');
    await user.click(radio);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('GameCard — active variant', () => {
  it('GC.7 — isActive=true: inline style sets accent borderColor + backgroundColor', () => {
    render(
      <GameCard
        icon={CoinVerticalIcon}
        title="Cara o cruz"
        description="desc"
        duration="~10s"
        isActive
      />,
    );
    const radio = screen.getByRole('radio') as HTMLElement;
    expect(radio).toHaveAttribute('aria-checked', 'true');
    // jsdom's getComputedStyle does not resolve CSS variables; read the raw
    // inline-style attribute via element.style.
    expect(radio.style.borderColor).toBe('var(--accent)');
    expect(radio.style.backgroundColor).toBe('var(--accent-bg-faint)');
  });

  it('GC.8 — isActive defaults to false (omitted prop): aria-checked=false, no inline style', () => {
    render(
      <GameCard icon={CoinVerticalIcon} title="Cara o cruz" description="desc" duration="~10s" />,
    );
    const radio = screen.getByRole('radio') as HTMLElement;
    expect(radio).toHaveAttribute('aria-checked', 'false');
    expect(radio.style.borderColor).toBe('');
    expect(radio.style.backgroundColor).toBe('');
  });
});
