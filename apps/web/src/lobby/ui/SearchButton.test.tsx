/**
 * SearchButton tests — presentational primary CTA for the lobby. Pure
 * component: native disabled attribute, onClick forwarding, default label.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SearchButton } from '@/lobby/ui/SearchButton';

describe('SearchButton — render contract', () => {
  it('SB.1 — default label "Buscar oponente" rendered when label prop omitted', () => {
    render(<SearchButton disabled={false} onClick={() => {}} />);
    expect(screen.getByRole('button', { name: 'Buscar oponente' })).toBeInTheDocument();
  });

  it('SB.2 — custom label rendered when label prop provided', () => {
    render(<SearchButton disabled={false} onClick={() => {}} label="Buscando…" />);
    // aria-label is fixed to "Buscar oponente"; the visible text is the label prop.
    expect(screen.getByText('Buscando…')).toBeInTheDocument();
  });

  it('SB.3 — disabled=true: native disabled attribute set', () => {
    render(<SearchButton disabled onClick={() => {}} />);
    expect(screen.getByRole('button', { name: 'Buscar oponente' })).toBeDisabled();
  });
});

describe('SearchButton — onClick wiring', () => {
  it('SB.4 — enabled click invokes onClick exactly once', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<SearchButton disabled={false} onClick={onClick} />);
    await user.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('SB.5 — disabled click does NOT invoke onClick', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<SearchButton disabled onClick={onClick} />);
    await user.click(screen.getByRole('button', { name: 'Buscar oponente' }));
    expect(onClick).not.toHaveBeenCalled();
  });
});
