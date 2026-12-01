/**
 * HistoryEmptyState tests — empty state shown when the user has no duels yet.
 * Pure presentational, 2 nav links (/lobby + /wallet), 2 headings, role=status.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HistoryEmptyState } from '@/history/ui/HistoryEmptyState';

describe('HistoryEmptyState', () => {
  it('HES.1 — renders the page-level h1 "Historial de duelos", no kicker (eyebrow ban)', () => {
    render(<HistoryEmptyState />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Historial de duelos' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Tu historial')).not.toBeInTheDocument();
  });

  it('HES.2 — renders the empty-state card with role=status and aria-label', () => {
    render(<HistoryEmptyState />);
    expect(screen.getByRole('status', { name: 'Sin duelos todavía' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Sin duelos todavía' }),
    ).toBeInTheDocument();
  });

  it('HES.3 — CTA link to /lobby ("Ir al lobby")', () => {
    render(<HistoryEmptyState />);
    expect(screen.getByRole('link', { name: 'Ir al lobby' })).toHaveAttribute('href', '/lobby');
  });

  it('HES.4 — Deposit shortcut link to /wallet ("Depositar")', () => {
    render(<HistoryEmptyState />);
    expect(screen.getByRole('link', { name: 'Depositar' })).toHaveAttribute('href', '/wallet');
    expect(screen.getByText('¿Necesitas USDC primero?')).toBeInTheDocument();
  });
});
