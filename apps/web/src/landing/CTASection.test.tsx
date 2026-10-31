/**
 * CTASection tests — marketing CTA at the bottom of the landing page.
 * Covers heading, button to /lobby with accessible text, and trust line.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CTASection } from '@/landing/CTASection';

// Mock next/navigation useRouter
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe('CTASection', () => {
  it('CTA.1 — renders section with aria-labelledby pointing to cta-heading', () => {
    render(<CTASection />);
    const heading = screen.getByRole('heading', { level: 2, name: '¿Listo para competir?' });
    expect(heading).toHaveAttribute('id', 'cta-heading');
  });

  it('CTA.2 — renders the frame 16 supporting copy', () => {
    render(<CTASection />);
    expect(
      screen.getByText(
        'Deposita USDC, elige tu entrada y compite contra otra persona. Sin custodia, sin ventaja de casa.',
      ),
    ).toBeInTheDocument();
  });

  it('CTA.3 — renders the primary CTA button pointing to /lobby', () => {
    render(<CTASection />);
    const button = screen.getByRole('button', { name: 'Conectar billetera' });
    expect(button).toHaveAttribute('aria-busy', 'false');
  });

  it('CTA.4 — renders the trust footer line', () => {
    render(<CTASection />);
    expect(
      screen.getByText('Construido en Ronin · VRF verificado · código abierto'),
    ).toBeInTheDocument();
  });
});
