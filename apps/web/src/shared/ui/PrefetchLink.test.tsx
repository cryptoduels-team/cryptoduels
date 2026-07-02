import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Must use vi.hoisted so the mock reference is available in vi.mock factory
const mockPreloadModule = vi.hoisted(() => vi.fn());
vi.mock('react-dom', () => ({
  preloadModule: mockPreloadModule,
}));

// Mock next/link
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: unknown } & React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}));

import { PrefetchLink } from './PrefetchLink';

describe('PrefetchLink', () => {
  beforeEach(() => {
    mockPreloadModule.mockClear();
  });

  it('PL.1 — renders as a Next.js Link with correct href', () => {
    render(<PrefetchLink href="/wallet/deposit">Depositar</PrefetchLink>);
    const link = screen.getByRole('link', { name: 'Depositar' });
    expect(link).toHaveAttribute('href', '/wallet/deposit');
  });

  it('PL.2 — onMouseEnter triggers preloadModule', () => {
    render(<PrefetchLink href="/wallet/deposit">Depositar</PrefetchLink>);
    fireEvent.mouseEnter(screen.getByRole('link'));
    expect(mockPreloadModule).toHaveBeenCalledWith('/wallet/deposit', { as: 'script' });
  });

  it('PL.3 — onFocus triggers preloadModule', () => {
    render(<PrefetchLink href="/wallet/deposit">Depositar</PrefetchLink>);
    fireEvent.focus(screen.getByRole('link'));
    expect(mockPreloadModule).toHaveBeenCalledWith('/wallet/deposit', { as: 'script' });
  });

  it('PL.4 — passes through extra props to the link', () => {
    render(
      <PrefetchLink href="/wallet/deposit" className="custom" data-testid="pl">
        Depositar
      </PrefetchLink>,
    );
    expect(screen.getByTestId('pl')).toHaveClass('custom');
  });

  it('PL.5 — non-string href skips preloadModule', () => {
    const hrefObj = { pathname: '/wallet/deposit' } as unknown as string;
    render(<PrefetchLink href={hrefObj}>Depositar</PrefetchLink>);
    fireEvent.mouseEnter(screen.getByRole('link'));
    expect(mockPreloadModule).not.toHaveBeenCalled();
  });

  it('PL.6a — chains onMouseEnter callback prop', () => {
    const onMouseEnter = vi.fn();
    render(
      <PrefetchLink href="/wallet/deposit" onMouseEnter={onMouseEnter}>
        Depositar
      </PrefetchLink>,
    );
    fireEvent.mouseEnter(screen.getByRole('link'));
    expect(onMouseEnter).toHaveBeenCalledOnce();
  });

  it('PL.6b — chains onFocus callback prop', () => {
    const onFocus = vi.fn();
    render(
      <PrefetchLink href="/wallet/deposit" onFocus={onFocus}>
        Depositar
      </PrefetchLink>,
    );
    fireEvent.focus(screen.getByRole('link'));
    expect(onFocus).toHaveBeenCalledOnce();
  });
});
