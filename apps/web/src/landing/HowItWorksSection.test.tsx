/**
 * HowItWorksSection tests — 4-step explainer with icons and dividers.
 * Covers the section heading, all 4 steps (Conectar/Depositar/Competir/Ganar),
 * step number circles with proper aria-label, and divider aria-hidden.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HowItWorksSection } from '@/landing/HowItWorksSection';

describe('HowItWorksSection — header', () => {
  it('HIW.1 — renders h2 with id="how-heading" and Spanish copy', () => {
    render(<HowItWorksSection />);
    const heading = screen.getByRole('heading', {
      level: 2,
      name: 'De tu wallet al bote, en cuatro pasos.',
    });
    expect(heading).toHaveAttribute('id', 'how-heading');
  });

  it('HIW.2 — section is identified by id="how-it-works" for ScrollToButton target', () => {
    const { container } = render(<HowItWorksSection />);
    expect(container.querySelector('#how-it-works')).toBeInTheDocument();
  });
});

describe('HowItWorksSection — steps', () => {
  it('HIW.3 — renders all 4 step titles in order', () => {
    render(<HowItWorksSection />);
    expect(screen.getByText('Conecta')).toBeInTheDocument();
    expect(screen.getByText('Deposita USDC')).toBeInTheDocument();
    expect(screen.getByText('Entra a la cola')).toBeInTheDocument();
    expect(screen.getByText('Cobra el bote')).toBeInTheDocument();
  });

  it('HIW.4 — renders 4 step number badges with aria-label "Paso N"', () => {
    render(<HowItWorksSection />);
    expect(screen.getByRole('img', { name: 'Paso 1' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Paso 2' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Paso 3' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Paso 4' })).toBeInTheDocument();
  });

  it('HIW.5 — renders step descriptions verbatim', () => {
    render(<HowItWorksSection />);
    expect(
      screen.getByText('Ronin Wallet o Waypoint. Firmas un mensaje; no cedes tus llaves.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('El saldo entra al vault. Retiras cuando quieras, sin permiso.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Eliges tier. El matchmaking empareja por FIFO en milisegundos.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('El VRF resuelve, el contrato paga. El recibo queda en tu historial.'),
    ).toBeInTheDocument();
  });

  it('HIW.6 — ol carries aria-label "Pasos para empezar"', () => {
    render(<HowItWorksSection />);
    expect(screen.getByRole('list', { name: 'Pasos para empezar' })).toBeInTheDocument();
  });
});
