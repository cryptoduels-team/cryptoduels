import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SkipLink } from './SkipLink';

// Mock useId to return a stable value
vi.mock('react', async () => {
  const actual = await vi.importActual('react');
  return { ...actual, useId: () => ':test-id:' };
});

describe('SkipLink', () => {
  it('renders a link with href="#main-content"', () => {
    render(<SkipLink />);
    const link = screen.getByRole('link', { name: /saltar al contenido/i });
    expect(link).toHaveAttribute('href', '#main-content');
  });

  it('is visually hidden but focusable via Tab', () => {
    render(<SkipLink />);
    const link = screen.getByRole('link', { name: /saltar al contenido/i });
    expect(link.className).toContain('sr-only');
    expect(link.tagName).toBe('A');
  });

  it('becomes visible on focus for keyboard users', async () => {
    render(<SkipLink />);
    const link = screen.getByRole('link', { name: /saltar al contenido/i });
    link.focus();
    expect(link).toHaveFocus();
    expect(link.className).toContain('focus:not-sr-only');
  });
});
