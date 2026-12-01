/**
 * ChessControls tests — resign + draw-offer buttons with two-click confirm flow
 * and mock-mode branch where opponent draw offers don't accept-flow (auto-accept
 * is handled by useChessActions in mock mode).
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChessControls } from '@/games/chess/ChessControls';

const baseProps = {
  confirmResign: false,
  drawOffered: false,
  opponentOfferedDraw: false,
  isMockMode: false,
  onResign: vi.fn(),
  onOfferDraw: vi.fn(),
  onAcceptDraw: vi.fn(),
};

describe('ChessControls — resign button', () => {
  it('CC.1 — confirmResign=false: shows "Rendirse" label + aria', () => {
    render(<ChessControls {...baseProps} />);
    expect(screen.getByRole('button', { name: 'Rendirse' })).toBeInTheDocument();
  });

  it('CC.2 — confirmResign=true: shows "Confirmar rendición" aria + danger color class', () => {
    const { container } = render(<ChessControls {...baseProps} confirmResign />);
    const btn = screen.getByRole('button', { name: 'Confirmar rendición' });
    expect(btn).toBeInTheDocument();
    expect(btn).toHaveClass('text-danger');
    expect(container).toBeTruthy();
  });

  it('CC.3 — click on resign button invokes onResign', async () => {
    const onResign = vi.fn();
    render(<ChessControls {...baseProps} onResign={onResign} />);
    await userEvent.click(screen.getByRole('button', { name: 'Rendirse' }));
    expect(onResign).toHaveBeenCalledTimes(1);
  });
});

describe('ChessControls — draw-offer button', () => {
  it('CC.4 — default state: "Ofrecer tablas" + click invokes onOfferDraw', async () => {
    const onOfferDraw = vi.fn();
    render(<ChessControls {...baseProps} onOfferDraw={onOfferDraw} />);
    const btn = screen.getByRole('button', { name: 'Ofrecer tablas' });
    await userEvent.click(btn);
    expect(onOfferDraw).toHaveBeenCalledTimes(1);
  });

  it('CC.5 — drawOffered=true: disabled + "Tablas ofrecidas..."', () => {
    render(<ChessControls {...baseProps} drawOffered />);
    const btn = screen.getByRole('button', { name: 'Tablas ofrecidas' });
    expect(btn).toBeDisabled();
    expect(btn.textContent).toContain('Tablas ofrecidas...');
  });
});

describe('ChessControls — opponent draw offer (production)', () => {
  it('CC.6 — opponentOfferedDraw + !isMockMode: shows "Aceptar tablas" + click invokes onAcceptDraw', async () => {
    const onAcceptDraw = vi.fn();
    render(
      <ChessControls
        {...baseProps}
        opponentOfferedDraw
        isMockMode={false}
        onAcceptDraw={onAcceptDraw}
      />,
    );
    const btn = screen.getByRole('button', { name: 'Aceptar tablas' });
    await userEvent.click(btn);
    expect(onAcceptDraw).toHaveBeenCalledTimes(1);
  });
});

describe('ChessControls — opponent draw offer (mock mode)', () => {
  it('CC.7 — opponentOfferedDraw + isMockMode=true: still shows "Ofrecer tablas" (no accept branch)', () => {
    render(<ChessControls {...baseProps} opponentOfferedDraw isMockMode />);
    expect(screen.getByRole('button', { name: 'Ofrecer tablas' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aceptar tablas' })).not.toBeInTheDocument();
  });
});
