/**
 * TrustSection — the full transparency section (frame 15).
 *
 * Tests cover the new structure: head+proof grid, economy tier table, and
 * scale facts.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TrustSection } from '@/landing/TrustSection';

describe('TrustSection — head', () => {
  it('TS.1 — renders eyebrow "03 / TRANSPARENCIA"', () => {
    render(<TrustSection />);
    expect(screen.getByText('03 / TRANSPARENCIA')).toBeInTheDocument();
  });

  it('TS.2 — renders the h2 headline', () => {
    render(<TrustSection />);
    expect(screen.getByText('No te pedimos que confíes.')).toBeInTheDocument();
  });

  it('TS.3 — renders the paragraph description', () => {
    render(<TrustSection />);
    expect(screen.getByText(/Cada duelo es una transacción en Ronin/)).toBeInTheDocument();
  });

  it('TS.4 — renders all three trust bullets', () => {
    render(<TrustSection />);
    expect(screen.getByText(/El bote se bloquea antes de empezar/)).toBeInTheDocument();
    expect(screen.getByText(/La semilla la firma el VRF/)).toBeInTheDocument();
    expect(screen.getByText(/El pago lo ejecuta el contrato/)).toBeInTheDocument();
  });

  it('TS.5 — renders "Leer el contrato verificado" link', () => {
    render(<TrustSection />);
    expect(screen.getByText('Leer el contrato verificado')).toBeInTheDocument();
  });

  it('TS.5b — renders actor-facing guarantee heading', () => {
    render(<TrustSection />);
    expect(screen.getByText('Lo que ve el jugador, no lo que prometemos.')).toBeInTheDocument();
  });
});

describe('TrustSection — proof card', () => {
  it('TS.6 — renders proof card header', () => {
    render(<TrustSection />);
    expect(screen.getByText('RECIBO DE DUELO · #1F4A')).toBeInTheDocument();
  });

  it('TS.7 — renders proof card rows', () => {
    render(<TrustSection />);
    expect(screen.getByText('CONTRATO')).toBeInTheDocument();
    expect(screen.getByText('SOLICITUD VRF')).toBeInTheDocument();
  });

  it('TS.8 — renders proof result', () => {
    render(<TrustSection />);
    expect(screen.getByText('RESULTADO')).toBeInTheDocument();
    expect(screen.getByText('PAGO AL GANADOR')).toBeInTheDocument();
  });
});

describe('TrustSection — economy / tiers', () => {
  it('TS.9 — renders economy eyebrow and heading', () => {
    render(<TrustSection />);
    expect(screen.getByText('04 / ECONOMÍA')).toBeInTheDocument();
    expect(screen.getByText('Cuotas claras, premios exactos.')).toBeInTheDocument();
  });

  it('TS.10 — renders economy note', () => {
    render(<TrustSection />);
    expect(screen.getByText(/La comisión se calcula sobre el bote/)).toBeInTheDocument();
  });

  it('TS.11 — renders tier rows', () => {
    render(<TrustSection />);
    expect(screen.getByText('TIER 01')).toBeInTheDocument();
    expect(screen.getByText('TIER 06')).toBeInTheDocument();
  });
});

describe('TrustSection — scale / facts', () => {
  it('TS.12 — renders scale eyebrow and heading', () => {
    render(<TrustSection />);
    expect(screen.getByText('05 / ESCALA')).toBeInTheDocument();
    expect(screen.getByText('Preparado para la avalancha.')).toBeInTheDocument();
  });

  it('TS.13 — renders all facts', () => {
    render(<TrustSection />);
    expect(screen.getByText('Colas en memoria, coordinadas por Redis')).toBeInTheDocument();
    expect(screen.getByText('Un solo dueño por duelo')).toBeInTheDocument();
    expect(screen.getByText('Liquidación idempotente')).toBeInTheDocument();
  });
});
