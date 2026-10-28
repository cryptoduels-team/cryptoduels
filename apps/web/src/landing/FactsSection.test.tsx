/**
 * FactsSection — scale facts card for the transparency section.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FactsSection } from '@/landing/FactsSection';

describe('FactsSection', () => {
  it('FS.1 — renders section heading', () => {
    render(<FactsSection />);
    expect(screen.getByText('Preparado para la avalancha.')).toBeInTheDocument();
  });

  it('FS.2 — renders section eyebrow', () => {
    render(<FactsSection />);
    expect(screen.getByText('05 / ESCALA')).toBeInTheDocument();
  });

  it('FS.3 — renders note about scaling', () => {
    render(<FactsSection />);
    expect(
      screen.getByText('La misma arquitectura para 50 jugadores que para 50.000.'),
    ).toBeInTheDocument();
  });

  it('FS.4 — renders all three facts', () => {
    render(<FactsSection />);
    expect(screen.getByText('Colas en memoria, coordinadas por Redis')).toBeInTheDocument();
    expect(screen.getByText('Un solo dueño por duelo')).toBeInTheDocument();
    expect(screen.getByText('Liquidación idempotente')).toBeInTheDocument();
  });

  it('FS.5 — renders fact descriptions', () => {
    render(<FactsSection />);
    expect(screen.getByText(/Miles de jugadores esperando a la vez/)).toBeInTheDocument();
    expect(
      screen.getByText(/El worker autoritativo evita dobles liquidaciones/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Si el VRF tarda/)).toBeInTheDocument();
  });

  it('FS.6 — has labelled aria region', () => {
    const { container } = render(<FactsSection />);
    const section = container.querySelector('section[aria-label="Escala"]');
    expect(section).not.toBeNull();
  });
});
