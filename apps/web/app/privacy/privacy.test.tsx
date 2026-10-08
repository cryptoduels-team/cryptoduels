/**
 * The privacy page is a compliance surface: it must name the processing the app
 * actually does.
 *
 * Why this test exists: the app used to render a consent banner that said
 * "Usamos cookies para mejorar tu experiencia" while setting ZERO cookies, with
 * no way to refuse. The banner is gone; the truthful statement lives here, and
 * this pins it so a later edit cannot quietly drop the analytics mention — nor
 * reintroduce the false claim.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PrivacyPage from './page';

describe('privacy page', () => {
  it('PP.1 — names the analytics processor it actually uses', () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/encargado del tratamiento/)).toBeInTheDocument();
  });

  it('PP.2 — states that no cookies are used, and never claims otherwise', () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/No usamos\s+cookies/)).toBeInTheDocument();
    // The old banner's wording. If it ever comes back, it comes back as a lie.
    expect(screen.queryByText(/Usamos cookies para mejorar/)).toBeNull();
  });
});
