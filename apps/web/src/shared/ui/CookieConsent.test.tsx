/**
 * CookieConsent tests — GDPR/EAA cookie consent banner.
 * Covers: banner renders with cookie message, accept button dismisses banner,
 * does not render when consent already stored in localStorage.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({ get: vi.fn().mockReturnValue(null) }),
}));

// eslint-disable-next-line import/order
import { CookieConsent } from '@/shared/ui/CookieConsent';

describe('CookieConsent — banner rendering', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('CC.1 — renders cookie consent banner with message', () => {
    render(<CookieConsent />);
    expect(screen.getByText(/cookies/i)).toBeInTheDocument();
  });

  it('CC.2 — renders accept button', () => {
    render(<CookieConsent />);
    expect(screen.getByRole('button', { name: /aceptar/i })).toBeInTheDocument();
  });

  it('CC.3 — clicking accept dismisses the banner and stores consent', () => {
    render(<CookieConsent />);
    expect(screen.getByText(/cookies/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /aceptar/i }));
    expect(screen.queryByText(/cookies/i)).not.toBeInTheDocument();
    expect(localStorage.getItem('cookie-consent')).toBe('accepted');
  });

  it('CC.4 — does not render when consent already stored', () => {
    localStorage.setItem('cookie-consent', 'accepted');
    render(<CookieConsent />);
    expect(screen.queryByText(/cookies/i)).not.toBeInTheDocument();
  });
});
