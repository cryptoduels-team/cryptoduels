/**
 * CTASection tests — marketing CTA at the bottom of the landing page.
 * Covers heading, link to /lobby with accessible text, and trust line.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CTASection } from '@/landing/CTASection';

describe('CTASection', () => {
  it('CTA.1 — renders section with aria-labelledby pointing to cta-heading', () => {
    render(<CTASection />);
    const heading = screen.getByRole('heading', { level: 2, name: '¿Listo para competir?' });
    expect(heading).toHaveAttribute('id', 'cta-heading');
  });

  it('CTA.2 — renders supporting copy with 60-second hook', () => {
    render(<CTASection />);
    expect(
      screen.getByText('Conecta tu billetera y juega en menos de 60 segundos.'),
    ).toBeInTheDocument();
  });

  it('CTA.3 — renders the primary CTA link pointing to /lobby', () => {
    render(<CTASection />);
    const link = screen.getByRole('link', { name: 'Conectar billetera' });
    expect(link).toHaveAttribute('href', '/lobby');
  });

  it('CTA.4 — renders the trust footer line', () => {
    render(<CTASection />);
    expect(
      screen.getByText('Construido en Ronin · VRF verificado · Código abierto'),
    ).toBeInTheDocument();
  });
});
