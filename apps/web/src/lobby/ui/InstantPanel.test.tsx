/**
 * InstantPanel — instant game mode panel with four game cards, CTA, and steps.
 *
 * Spec: S4 (Body → Main Row → Instant Panel).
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
  onSelectGame: vi.fn(),
  selectedGameId: 0,
};

describe('InstantPanel — render contract', () => {
  it('IP.1 — renders panel head: title + subtitle + Cola única chip', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Modo instantáneo' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Una sola cola para los cuatro juegos de azar. El servidor asigna el juego.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Cola única')).toBeInTheDocument();
  });

  it('IP.2 — renders game cards for all available instant games', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    const buttons = screen.getAllByRole('button', {
      name: /Cara o cruz|Dados|Mayor o menor|Ajedrez|Piedra, papel o tijera/,
    });
    expect(buttons).toHaveLength(5);
  });

  it('IP.3 — renders CTA button with tier amount in label', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    const cta = screen.getByRole('button', { name: /Buscar duelo/i });
    expect(cta).toHaveTextContent('Buscar duelo · 10.00 USDC');
  });

  it('IP.4 — renders average wait time when provided', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    expect(screen.getByText('Espera media')).toBeInTheDocument();
    expect(screen.getByText('~12s')).toBeInTheDocument();
  });

  it('IP.5 — hides average wait when NOT provided', () => {
    render(<InstantPanel {...DEFAULT_PROPS} avgWaitTime={undefined} />);
    expect(screen.queryByText('Espera media')).not.toBeInTheDocument();
  });

  it('IP.6 — renders three static steps', () => {
    render(<InstantPanel {...DEFAULT_PROPS} />);
    // The number and the label are separate spans in the design (the number is
    // the brand-coloured step mark), so they are queried as the two parts.
    expect(screen.getByText('01')).toBeInTheDocument();
    expect(screen.getByText('Deposita USDC')).toBeInTheDocument();
    expect(screen.getByText('02')).toBeInTheDocument();
    expect(screen.getByText('Entra a la cola')).toBeInTheDocument();
    expect(screen.getByText('03')).toBeInTheDocument();
    expect(screen.getByText('Cobra el bote')).toBeInTheDocument();
  });
});

describe('InstantPanel — game selection', () => {
  it('IP.7 — clicking a game card invokes onSelectGame with that game id', () => {
    const onSelect = vi.fn();
    render(<InstantPanel {...DEFAULT_PROPS} onSelectGame={onSelect} selectedGameId={0} />);
    const diceCard = screen.getByRole('button', { name: /Dados/ });
    fireEvent.click(diceCard);
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it('IP.8 — selected game card has aria-pressed="true"', () => {
    render(<InstantPanel {...DEFAULT_PROPS} selectedGameId={2} />);
    const higherLowerCard = screen.getByRole('button', { name: /Mayor o menor/ });
    expect(higherLowerCard).toHaveAttribute('aria-pressed', 'true');
  });

  it('IP.9 — unselected game card has aria-pressed="false"', () => {
    render(<InstantPanel {...DEFAULT_PROPS} selectedGameId={0} />);
    const diceCard = screen.getByRole('button', { name: /Dados/ });
    expect(diceCard).toHaveAttribute('aria-pressed', 'false');
  });

  it('IP.10 — clicking a game card invokes onSelectGame (selection signal)', async () => {
    const onSelect = vi.fn();
    render(<InstantPanel {...DEFAULT_PROPS} onSelectGame={onSelect} selectedGameId={0} />);
    const diceCard = screen.getByRole('button', { name: /Dados/ });
    fireEvent.click(diceCard);
    expect(onSelect).toHaveBeenCalledWith(1);
  });
});

describe('InstantPanel — search button', () => {
  it('IP.10 — enabled search: click invokes onSearch', () => {
    const onSearch = vi.fn();
    render(<InstantPanel {...DEFAULT_PROPS} onSearch={onSearch} />);
    const cta = screen.getByRole('button', { name: /Buscar duelo/i });
    fireEvent.click(cta);
    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  it('IP.11 — disabled search: click does NOT invoke onSearch', () => {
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
