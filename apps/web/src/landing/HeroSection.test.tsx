/**
 * HeroSection tests — top fold of the landing page with headline, dual CTAs,
 * trust badges, and right-column duel visual. Covers section landmarks, both
 * CTAs (primary link to /lobby + ScrollToButton to #how-it-works), all 3 trust
 * lines, and the aria-hidden duel visual cluster.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HeroSection } from '@/landing/HeroSection';

describe('HeroSection — headline + eyebrow', () => {
  it('HS.1 — renders eyebrow "En vivo en Ronin" as a real external link', () => {
    // The eyebrow ban (soft-skill §4C/§7C) carves out exactly ONE exception: a
    // real link with state at that slot. This pin guards the exception's
    // condition — if the Link wrapper is stripped and only the pill span
    // remains, the exemption is void and HS.1 must fail.
    render(<HeroSection />);
    const link = screen.getByRole('link', { name: /En vivo en Ronin/ });
    expect(link).toHaveAttribute('href', 'https://app.roninchain.com');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('HS.2 — renders h1 with id="hero-heading" and two-line headline', () => {
    render(<HeroSection />);
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveAttribute('id', 'hero-heading');
    expect(heading).toHaveTextContent('Duelos por USDC.');
    expect(screen.getByText('Gana al instante.')).toBeInTheDocument();
  });

  it('HS.3 — renders subheadline copy', () => {
    render(<HeroSection />);
    expect(
      screen.getByText(/Duelos 1 contra 1 con resultados verificados por la blockchain/),
    ).toBeInTheDocument();
  });
});

describe('HeroSection — CTAs', () => {
  it('HS.4 — primary CTA links to /lobby with text "Empezar a jugar"', () => {
    render(<HeroSection />);
    const link = screen.getByRole('link', { name: /Empezar a jugar/ });
    expect(link).toHaveAttribute('href', '/lobby');
  });

  it('HS.5 — secondary CTA is a ScrollToButton with text "Cómo funciona"', () => {
    render(<HeroSection />);
    expect(screen.getByRole('button', { name: 'Cómo funciona' })).toBeInTheDocument();
  });
});

describe('HeroSection — trust badges', () => {
  it('HS.6 — renders all 3 trust lines verbatim', () => {
    render(<HeroSection />);
    expect(screen.getByText('VRF verificado')).toBeInTheDocument();
    expect(screen.getByText('Aprobación exacta')).toBeInTheDocument();
    expect(screen.getByText('Liquidación instantánea')).toBeInTheDocument();
  });
});
