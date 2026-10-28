/**
 * HeroReceipt — static illustration of an on-chain receipt card.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HeroReceipt } from '@/landing/HeroReceipt';

vi.mock('next/link', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  default: ({ children, ...props }: any) => <a {...props}>{children}</a>,
}));

describe('HeroReceipt', () => {
  it('HR.1 — renders header "RECIBO ON-CHAIN"', () => {
    render(<HeroReceipt />);
    expect(screen.getByText('RECIBO ON-CHAIN')).toBeInTheDocument();
  });

  it('HR.2 — renders "Ver en el explorador ↗" link', () => {
    render(<HeroReceipt />);
    expect(screen.getByText('Ver en el explorador ↗')).toBeInTheDocument();
  });

  it('HR.3 — renders transaction hash row', () => {
    render(<HeroReceipt />);
    expect(screen.getByText('Transacción')).toBeInTheDocument();
    expect(screen.getByText('0x7f3a…a91c')).toBeInTheDocument();
  });

  it('HR.4 — renders VRF seed row', () => {
    render(<HeroReceipt />);
    expect(screen.getByText('Semilla VRF')).toBeInTheDocument();
    expect(screen.getByText('0x91af…02bd')).toBeInTheDocument();
  });

  it('HR.5 — renders block number row', () => {
    render(<HeroReceipt />);
    expect(screen.getByText('Bloque')).toBeInTheDocument();
    expect(screen.getByText('42.118.910')).toBeInTheDocument();
  });

  it('HR.6 — is marked aria-hidden (static illustration)', () => {
    const { container } = render(<HeroReceipt />);
    const root = container.firstChild as HTMLElement;
    expect(root.getAttribute('aria-hidden')).toBe('true');
  });
});
