/**
 * Pagination tests — nav with "showing X–Y of Z" label and prev/next buttons.
 * Delegates math to computePaginationDisplay (tested at 100% in lib/).
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Pagination } from '@/history/ui/Pagination';

describe('Pagination — render contract', () => {
  it('PG.1 — renders nav labelled "Paginación" with start–end of total', () => {
    render(<Pagination currentPage={2} totalItems={47} pageSize={10} onPageChange={() => {}} />);
    expect(screen.getByRole('navigation', { name: 'Paginación' })).toBeInTheDocument();
    expect(screen.getByText('Mostrando 11–20 de 47')).toBeInTheDocument();
  });

  it('PG.2 — currentPage=1: prev button disabled, next button enabled', () => {
    render(<Pagination currentPage={1} totalItems={47} pageSize={10} onPageChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Página siguiente' })).not.toBeDisabled();
  });

  it('PG.3 — currentPage=last: next disabled, prev enabled', () => {
    // 47 items, pageSize 10 → 5 pages. Page 5 is last.
    render(<Pagination currentPage={5} totalItems={47} pageSize={10} onPageChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Página anterior' })).not.toBeDisabled();
  });
});

describe('Pagination — onPageChange wiring', () => {
  it('PG.4 — clicking "Siguiente" invokes onPageChange(currentPage + 1)', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(
      <Pagination currentPage={2} totalItems={47} pageSize={10} onPageChange={onPageChange} />,
    );
    await user.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('PG.5 — clicking "Anterior" invokes onPageChange(currentPage - 1)', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(
      <Pagination currentPage={3} totalItems={47} pageSize={10} onPageChange={onPageChange} />,
    );
    await user.click(screen.getByRole('button', { name: 'Página anterior' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});
