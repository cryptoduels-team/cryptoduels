/**
 * ChessControls tests — draw-offer buttons and the mock-mode branch where
 * opponent draw offers don't accept-flow (auto-accept is handled by
 * useChessActions in mock mode).
 *
 * There is no resign control: CryptoDuels has no voluntary concession.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChessControls } from '@/games/chess/ChessControls';

const baseProps = {
  drawOffered: false,
  opponentOfferedDraw: false,
  isMockMode: false,
  onOfferDraw: vi.fn(),
  onAcceptDraw: vi.fn(),
};

describe('ChessControls — no resign control', () => {
  it('CC.1 — renders no resign button', () => {
    render(<ChessControls {...baseProps} />);
    expect(screen.queryByRole('button', { name: 'Rendirse' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Confirmar rendición' })).toBeNull();
  });
});

describe('ChessControls — draw-offer button', () => {
  it('CC.4 — default state: "Ofrecer tablas" + click invokes onOfferDraw', () => {
    const onOfferDraw = vi.fn();
    render(<ChessControls {...baseProps} onOfferDraw={onOfferDraw} />);
    const btn = screen.getByRole('button', { name: 'Ofrecer tablas' });
    fireEvent.click(btn);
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
  it('CC.6 — opponentOfferedDraw + !isMockMode: shows "Aceptar tablas" + click invokes onAcceptDraw', () => {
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
    fireEvent.click(btn);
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
