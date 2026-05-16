/**
 * BotOfferState tests — inline card for Property #8 bot offer.
 *
 * Verifies: render contract, countdown wired to expiresInMs,
 * Aceptar/Cancelar callbacks fire exactly once each, accessibility roles,
 * Spanish RAE copy.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BotOfferState } from '@/matchmaking/ui/BotOfferState';

describe('BotOfferState — render contract', () => {
  it('BO.1 — renders status region with title in Spanish RAE', () => {
    render(
      <BotOfferState
        expiresInMs={10_000}
        onAccept={() => {}}
        onDecline={() => {}}
        elapsedSeconds={5}
      />,
    );

    expect(
      screen.getByRole('heading', { level: 2, name: 'Sin oponente humano disponible' }),
    ).toBeInTheDocument();
  });

  it('BO.2 — renders the offer body explaining the bot opponent option', () => {
    render(
      <BotOfferState
        expiresInMs={10_000}
        onAccept={() => {}}
        onDecline={() => {}}
        elapsedSeconds={5}
      />,
    );

    // RAE: "Hemos buscado durante 0:05. ¿Quieres aceptar un duelo contra un oponente bot?"
    // Match the full body sentence to avoid colliding with the Aceptar button's
    // aria-label which also contains "oponente bot".
    expect(
      screen.getByText(/Hemos buscado durante.*oponente bot/i),
    ).toBeInTheDocument();
  });

  it('BO.3 — countdown reflects expiresInMs in whole seconds and updates on prop change', () => {
    const { rerender } = render(
      <BotOfferState
        expiresInMs={10_000}
        onAccept={() => {}}
        onDecline={() => {}}
        elapsedSeconds={5}
      />,
    );

    expect(screen.getByRole('timer')).toHaveTextContent('10');

    rerender(
      <BotOfferState
        expiresInMs={3_000}
        onAccept={() => {}}
        onDecline={() => {}}
        elapsedSeconds={5}
      />,
    );

    expect(screen.getByRole('timer')).toHaveTextContent('3');
  });

  it('BO.4 — Aceptar button wires onAccept', () => {
    const onAccept = vi.fn();
    render(
      <BotOfferState
        expiresInMs={10_000}
        onAccept={onAccept}
        onDecline={() => {}}
        elapsedSeconds={5}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /aceptar oponente bot/i }));

    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it('BO.5 — Cancelar búsqueda button wires onDecline', () => {
    const onDecline = vi.fn();
    render(
      <BotOfferState
        expiresInMs={10_000}
        onAccept={() => {}}
        onDecline={onDecline}
        elapsedSeconds={5}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /cancelar búsqueda/i }));

    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it('BO.6 — handles zero expiresInMs without crashing', () => {
    render(
      <BotOfferState
        expiresInMs={0}
        onAccept={() => {}}
        onDecline={() => {}}
        elapsedSeconds={5}
      />,
    );

    expect(screen.getByRole('timer')).toHaveTextContent('0');
  });

  it('BO.7 — Aceptar button has accessible label distinct from Cancelar', () => {
    render(
      <BotOfferState
        expiresInMs={10_000}
        onAccept={() => {}}
        onDecline={() => {}}
        elapsedSeconds={5}
      />,
    );

    const accept = screen.getByRole('button', { name: /aceptar oponente bot/i });
    const decline = screen.getByRole('button', { name: /cancelar búsqueda/i });

    expect(accept).not.toBe(decline);
  });
});
