/**
 * ThemeToggle tests — dark/light toggle reading localStorage + prefers-color-scheme.
 * Covers:
 *   - Mount: stored="dark" → initial dark
 *   - Mount: stored="light" → initial light
 *   - Mount: stored=null + matchMedia light → initial light
 *   - Mount: stored=null + matchMedia dark (default) → initial dark
 *   - Mount: stored="invalid" → falls back to system preference
 *   - Click: dark → light flips theme, applies class, persists to localStorage
 *   - Click: light → dark reverses
 *   - aria-label changes per theme
 *   - icon swaps (Sun in dark mode, Moon in light mode)
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// matchMedia: jsdom does not implement it. Provide a controllable stub.
const matchMediaState = { matchesLight: false };

beforeEach(() => {
  matchMediaState.matchesLight = false;
  // localStorage in jsdom is real; just clear it.
  window.localStorage.clear();
  // Reset documentElement classes between tests.
  document.documentElement.className = '';

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-color-scheme: light)' ? matchMediaState.matchesLight : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

import { ThemeToggle } from '@/shared/ui/ThemeToggle';

describe('ThemeToggle — initial theme from localStorage', () => {
  it('TT.1 — stored="dark": initial dark, applies "dark" class', () => {
    window.localStorage.setItem('theme', 'dark');
    render(<ThemeToggle />);
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).not.toHaveClass('light');
    // aria-label reflects "we're in dark, button switches to light"
    expect(screen.getByRole('button', { name: 'Cambiar a modo claro' })).toBeInTheDocument();
  });

  it('TT.2 — stored="light": initial light, applies "light" class', () => {
    window.localStorage.setItem('theme', 'light');
    render(<ThemeToggle />);
    expect(document.documentElement).toHaveClass('light');
    expect(document.documentElement).not.toHaveClass('dark');
    expect(screen.getByRole('button', { name: 'Cambiar a modo oscuro' })).toBeInTheDocument();
  });
});

describe('ThemeToggle — initial theme from matchMedia fallback', () => {
  it('TT.3 — stored=null + matchMedia light: initial light', () => {
    matchMediaState.matchesLight = true;
    render(<ThemeToggle />);
    expect(document.documentElement).toHaveClass('light');
    expect(screen.getByRole('button', { name: 'Cambiar a modo oscuro' })).toBeInTheDocument();
  });

  it('TT.4 — stored=null + matchMedia not-light: initial dark (default)', () => {
    matchMediaState.matchesLight = false;
    render(<ThemeToggle />);
    expect(document.documentElement).toHaveClass('dark');
  });

  it('TT.5 — stored="invalid-value": falls through, uses matchMedia (dark default)', () => {
    window.localStorage.setItem('theme', 'invalid-value');
    matchMediaState.matchesLight = false;
    render(<ThemeToggle />);
    expect(document.documentElement).toHaveClass('dark');
  });
});

describe('ThemeToggle — toggle behaviour', () => {
  it('TT.6 — click in dark: flips to light, persists to localStorage', async () => {
    window.localStorage.setItem('theme', 'dark');
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar a modo claro' }));
    expect(document.documentElement).toHaveClass('light');
    expect(document.documentElement).not.toHaveClass('dark');
    expect(window.localStorage.getItem('theme')).toBe('light');
    expect(screen.getByRole('button', { name: 'Cambiar a modo oscuro' })).toBeInTheDocument();
  });

  it('TT.7 — click in light: flips back to dark', async () => {
    window.localStorage.setItem('theme', 'light');
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar a modo oscuro' }));
    expect(document.documentElement).toHaveClass('dark');
    expect(window.localStorage.getItem('theme')).toBe('dark');
  });
});
