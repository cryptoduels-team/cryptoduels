/**
 * FilterBar tests — toolbar with 6 filter buttons. activeFilter prop drives
 * aria-pressed; clicking any filter invokes onFilterChange with its id.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FilterBar } from '@/history/ui/FilterBar';

describe('FilterBar — render contract', () => {
  it('FB.1 — renders 6 filter buttons inside a toolbar labelled "Filtrar duelos"', () => {
    render(<FilterBar activeFilter="all" onFilterChange={() => {}} />);
    const toolbar = screen.getByRole('toolbar', { name: 'Filtrar duelos' });
    const buttons = toolbar.querySelectorAll('button');
    expect(buttons).toHaveLength(6);
  });

  it('FB.2 — renders human-friendly labels (Todos / Victorias / Derrotas / Cara o cruz / Lanza dados / Mayor/menor)', () => {
    render(<FilterBar activeFilter="all" onFilterChange={() => {}} />);
    ['Todos', 'Victorias', 'Derrotas', 'Cara o cruz', 'Lanza dados', 'Mayor/menor'].forEach(
      (label) => {
        expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
      },
    );
  });
});

describe('FilterBar — aria-pressed reflects activeFilter', () => {
  it('FB.3 — activeFilter="wins": only "Victorias" button has aria-pressed=true', () => {
    render(<FilterBar activeFilter="wins" onFilterChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Victorias' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Derrotas' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});

describe('FilterBar — onFilterChange wiring', () => {
  it('FB.4 — clicking each filter button invokes onFilterChange with its id', async () => {
    const user = userEvent.setup();
    const onFilterChange = vi.fn();
    render(<FilterBar activeFilter="all" onFilterChange={onFilterChange} />);

    await user.click(screen.getByRole('button', { name: 'Victorias' }));
    expect(onFilterChange).toHaveBeenLastCalledWith('wins');

    await user.click(screen.getByRole('button', { name: 'Cara o cruz' }));
    expect(onFilterChange).toHaveBeenLastCalledWith('coin-flip');

    await user.click(screen.getByRole('button', { name: 'Mayor/menor' }));
    expect(onFilterChange).toHaveBeenLastCalledWith('higher-lower');
  });
});
