/**
 * ProofCard — verification proof card for the transparency section.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProofCard } from '@/landing/ProofCard';

vi.mock('next/link', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  default: ({ children, ...props }: any) => <a {...props}>{children}</a>,
}));

describe('ProofCard', () => {
  it('PC.1 — renders header with receipt ID', () => {
    render(<ProofCard />);
    expect(screen.getByText('RECIBO DE DUELO · #1F4A')).toBeInTheDocument();
  });

  it('PC.2 — renders game and tier info', () => {
    render(<ProofCard />);
    expect(screen.getByText('Dados · tier $5')).toBeInTheDocument();
  });

  it('PC.3 — renders verified status', () => {
    render(<ProofCard />);
    expect(screen.getByText('VERIFICADO')).toBeInTheDocument();
  });

  it('PC.4 — renders all proof rows', () => {
    render(<ProofCard />);
    expect(screen.getByText('CONTRATO')).toBeInTheDocument();
    expect(screen.getByText('TRANSACCIÓN')).toBeInTheDocument();
    expect(screen.getByText('SOLICITUD VRF')).toBeInTheDocument();
    expect(screen.getByText('SEMILLA')).toBeInTheDocument();
    expect(screen.getByText('BLOQUE')).toBeInTheDocument();
  });

  it('PC.5 — renders result with player names and scores', () => {
    render(<ProofCard />);
    expect(screen.getByText('RESULTADO')).toBeInTheDocument();
    expect(screen.getByText('kaito.ron 5 — 3 sin-nombre')).toBeInTheDocument();
  });

  it('PC.6 — renders payment to winner', () => {
    render(<ProofCard />);
    expect(screen.getByText('PAGO AL GANADOR')).toBeInTheDocument();
    expect(screen.getByText('+9,60 USDC')).toBeInTheDocument();
  });

  it('PC.7 — renders footer link to Ronin explorer', () => {
    render(<ProofCard />);
    expect(screen.getByText('Comprobar en el explorador de Ronin')).toBeInTheDocument();
  });

  it('PC.8 — is marked aria-hidden (static illustration)', () => {
    const { container } = render(<ProofCard />);
    const root = container.firstChild as HTMLElement;
    expect(root.getAttribute('aria-hidden')).toBe('true');
  });
});
