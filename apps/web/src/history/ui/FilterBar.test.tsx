/**
 * FilterBar tests — frame 10 geometry: search input, segment control, selects.
 * Checks search input, segment buttons with aria-pressed, and onFilterChange.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FilterBar } from '@/history/ui/FilterBar';

describe('FilterBar — render contract', () => {
  it('FB.1 — renders a search input labelled "Buscar por tx o rival"', () => {
    render(
      <FilterBar
        activeFilter="all"
        onFilterChange={() => {}}
        search=""
        onSearchChange={() => {}}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Buscar por tx o rival' })).toBeInTheDocument();
  });

  it('FB.2 — renders a segment group labelled "Filtrar por resultado"', () => {
    render(
      <FilterBar
        activeFilter="all"
        onFilterChange={() => {}}
        search=""
        onSearchChange={() => {}}
      />,
    );
    const group = screen.getByRole('group', { name: 'Filtrar por resultado' });
    const buttons = group.querySelectorAll('button');
    expect(buttons).toHaveLength(4);
  });

  it('FB.3 — renders human-friendly segment labels (Todos / Ganados / Perdidos / Reembolsos)', () => {
    render(
      <FilterBar
        activeFilter="all"
        onFilterChange={() => {}}
        search=""
        onSearchChange={() => {}}
      />,
    );
    ['Todos', 'Ganados', 'Perdidos', 'Reembolsos'].forEach((label) => {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    });
  });

  it('FB.4 — renders tier and date selects', () => {
    render(
      <FilterBar
        activeFilter="all"
        onFilterChange={() => {}}
        search=""
        onSearchChange={() => {}}
      />,
    );
    // Buttons are used for selects in the frame.
    expect(screen.getByRole('button', { name: /Seleccionar tier/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Seleccionar rango de fecha/ })).toBeInTheDocument();
  });
});

describe('FilterBar — aria-pressed reflects activeFilter', () => {
  it('FB.5 — activeFilter="wins": only "Ganados" button has aria-pressed=true', () => {
    render(
      <FilterBar
        activeFilter="wins"
        onFilterChange={() => {}}
        search=""
        onSearchChange={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Ganados' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Perdidos' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('FB.6 — activeFilter="losses": only "Perdidos" button has aria-pressed=true', () => {
    render(
      <FilterBar
        activeFilter="losses"
        onFilterChange={() => {}}
        search=""
        onSearchChange={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Perdidos' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Ganados' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});

describe('FilterBar — onFilterChange wiring', () => {
  it('FB.7 — clicking each segment invokes onFilterChange with its id', async () => {
    const user = userEvent.setup();
    const onFilterChange = vi.fn();
    render(
      <FilterBar
        activeFilter="all"
        onFilterChange={onFilterChange}
        search=""
        onSearchChange={() => {}}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Ganados' }));
    expect(onFilterChange).toHaveBeenLastCalledWith('wins');

    await user.click(screen.getByRole('button', { name: 'Reembolsos' }));
    expect(onFilterChange).toHaveBeenLastCalledWith('refunds');
  });
});

describe('FilterBar — search input', () => {
  it('FB.8 — changing search input invokes onSearchChange', async () => {
    const onSearchChange = vi.fn();
    render(
      <FilterBar
        activeFilter="all"
        onFilterChange={() => {}}
        search=""
        onSearchChange={onSearchChange}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Buscar por tx o rival' });
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(onSearchChange).toHaveBeenCalledWith('abc');
  });

  it('FB.9 — search reflects value prop', () => {
    render(
      <FilterBar
        activeFilter="all"
        onFilterChange={() => {}}
        search="hello"
        onSearchChange={() => {}}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Buscar por tx o rival' });
    expect(input).toHaveValue('hello');
  });
});
