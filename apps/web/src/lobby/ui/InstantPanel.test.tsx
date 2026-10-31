/**
 * InstantPanel — decorative display of instant (azar) games + search CTA.
 *
 * After L6 the game chips are non-interactive decorative <div>s.
 * The CTA button remains for instant-mode search navigation.
 *
 * Spec: S4 (Body → Main Row → Instant Panel)
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstantPanel } from '@/lobby/ui/InstantPanel';

afterEach(() => {
  vi.unstubAllGlobals();
});

const DEFAULT_PROPS = {
  selectedTierAmount: '10.00',
  onSearch: vi.fn(),
  canSearch: true,
  isConnected: true,
  avgWaitTime: '~12s',
};

describe('InstantPanel — render contract', () => {
  it('IP.1 — renders panel head: title + subtitle', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Modo instantáneo' })).toBeInTheDocument();
    expect(
      screen.getByText('Una sola cola para los tres juegos de azar. El servidor asigna el juego.'),
    ).toBeInTheDocument();
  });

  it('IP.10 — panel head carries the frame’s single-queue badge', () => {
    // Frame 01 “Chip COLA ÚNICA”: the head states the rule the panel obeys, so
    // a reader does not have to infer it from the three chips below.
    render(<InstantPanel {...DEFAULT_PROPS} />);
    expect(screen.getByText('COLA ÚNICA')).toBeInTheDocument();
  });

  it('IP.11 — the single-queue badge is a label, not a control', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    expect(screen.queryByRole('button', { name: /COLA ÚNICA/ })).not.toBeInTheDocument();
  });

  it('IP.2 — renders game chips for the three active instant games', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    // Chips are <div> elements with role="img"
    const imgLabels = screen.getAllByRole('img');
    expect(imgLabels.some((el) => el.getAttribute('aria-label') === 'Cara o cruz')).toBe(true);
    expect(imgLabels.some((el) => el.getAttribute('aria-label') === 'Dados')).toBe(true);
    expect(imgLabels.some((el) => el.getAttribute('aria-label') === 'Mayor o menor')).toBe(true);
  });

  it('IP.3 — game chips are NOT interactive (no button elements for games)', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    const gameButtons = screen.queryAllByRole('button', {
      name: /Cara o cruz|Dados|Mayor o menor/,
    });
    expect(gameButtons).toHaveLength(0);
  });

  it('IP.4 — renders CTA button with tier amount in label', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    const cta = screen.getByRole('button', { name: /Buscar duelo/i });
    expect(cta).toHaveTextContent('Buscar duelo · 10.00 USDC');
  });

  it('IP.5 — renders average wait time when provided', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    expect(screen.getByText('Espera media')).toBeInTheDocument();
    expect(screen.getByText('~12s')).toBeInTheDocument();
  });

  it('IP.6 — hides average wait when NOT provided', () => {
    render(<InstantPanel {...DEFAULT_PROPS} avgWaitTime={undefined} />);
    expect(screen.queryByText('Espera media')).not.toBeInTheDocument();
  });

  it('IP.7 — renders three static steps', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    expect(screen.getByText('01')).toBeInTheDocument();
    expect(screen.getByText('Deposita USDC')).toBeInTheDocument();
    expect(screen.getByText('02')).toBeInTheDocument();
    expect(screen.getByText('Entra a la cola')).toBeInTheDocument();
    expect(screen.getByText('03')).toBeInTheDocument();
    expect(screen.getByText('Cobra el bote')).toBeInTheDocument();
  });
});

describe('InstantPanel — search button', () => {
  it('IP.8 — enabled search: click invokes onSearch', () => {
    const onSearch = vi.fn();
    render(<InstantPanel {...DEFAULT_PROPS} onSearch={onSearch} />);
    const cta = screen.getByRole('button', { name: /Buscar duelo/i });
    fireEvent.click(cta);
    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  it('IP.9 — disabled search: click does NOT invoke onSearch', () => {
    const onSearch = vi.fn();
    render(
      <InstantPanel {...DEFAULT_PROPS} onSearch={onSearch} canSearch={false} isConnected={true} />,
    );
    const cta = screen.getByRole('button', { name: /Buscar duelo/i });
    expect(cta).toBeDisabled();
    fireEvent.click(cta);
    expect(onSearch).not.toHaveBeenCalled();
  });
});
