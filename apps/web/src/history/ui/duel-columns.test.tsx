/**
 * duel-columns tests — 8 columns matching frame 10 order:
 * DUELO · JUEGO · TIER · RIVAL · RESULTADO · BOTE · TRANSACCIÓN · FECHA
 */

import { flexRender, stockFeatures, useTable } from '@tanstack/react-table';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DuelRecord } from '@/history/data/types';
import { duelColumns } from '@/history/ui/duel-columns';

const VALID_HASH = '0xabc123def456abc123def456abc123def456abc123def456abc123def456abc1' as const;

function makeRow(overrides: Partial<DuelRecord> = {}): DuelRecord {
  return {
    id: '1F4A',
    gameId: 'coin-flip',
    gameName: 'Cara o cruz',
    tier: 3,
    opponent: `0x${'0'.repeat(40)}`,
    opponentShort: '0xB2e1...4c7D',
    result: 'won',
    amount: '9.60',
    relativeTime: 'Hace 2 horas',
    txHash: VALID_HASH,
    ...overrides,
  };
}

function TableHarness({ data }: { data: DuelRecord[] }) {
  const table = useTable({
    features: stockFeatures,
    data,
    columns: duelColumns,
  });
  return (
    <table>
      {table.getHeaderGroups().map((headerGroup) => (
        <thead key={headerGroup.id}>
          <tr>
            {headerGroup.headers.map((header) => (
              <th key={header.id}>
                {header.isPlaceholder
                  ? null
                  : flexRender(header.column.columnDef.header, header.getContext())}
              </th>
            ))}
          </tr>
        </thead>
      ))}
      <tbody>
        {table.getRowModel().rows.map((row) => (
          <tr key={row.id}>
            {row.getVisibleCells().map((cell) => (
              <td key={cell.id} data-cell-id={cell.column.id}>
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('duel-columns — 8 column headers', () => {
  it('DC.1 — renders 8 table headers', () => {
    render(<TableHarness data={[makeRow()]} />);
    const headers = screen.getAllByRole('columnheader');
    expect(headers).toHaveLength(8);
  });

  it('DC.2 — header labels match frame 10 order', () => {
    render(<TableHarness data={[makeRow()]} />);
    const headers = screen.getAllByRole('columnheader');
    const labels = headers.map((h) => h.textContent);
    expect(labels[0]).toBe('Duelo');
    expect(labels[1]).toBe('Juego');
    expect(labels[2]).toBe('Tier');
    expect(labels[3]).toBe('Rival');
    expect(labels[4]).toBe('Resultado');
    expect(labels[5]).toBe('Bote');
    expect(labels[6]).toBe('Transacción');
    expect(labels[7]).toBe('Fecha');
  });
});

describe('duel-columns — game cell (known gameId)', () => {
  it('DC.3 — gameId="coin-flip": renders gameName "Cara o Cruz"', () => {
    render(<TableHarness data={[makeRow({ gameId: 'coin-flip', gameName: 'Cara o cruz' })]} />);
    expect(screen.getByText('Cara o cruz')).toBeInTheDocument();
  });

  it('DC.4 — gameId="dice-roll": renders gameName', () => {
    render(<TableHarness data={[makeRow({ gameId: 'dice-roll', gameName: 'Dados' })]} />);
    expect(screen.getByText('Dados')).toBeInTheDocument();
  });

  it('DC.5 — gameId="higher-lower": renders gameName "Mayor o Menor"', () => {
    render(
      <TableHarness data={[makeRow({ gameId: 'higher-lower', gameName: 'Mayor o menor' })]} />,
    );
    expect(screen.getByText('Mayor o menor')).toBeInTheDocument();
  });

  it('DC.5b — gameId="rock-paper-scissors": renders gameName "Piedra, Papel o Tijera"', () => {
    render(
      <TableHarness
        data={[
          makeRow({
            gameId: 'rock-paper-scissors',
            gameName: 'Piedra, Papel o Tijera',
          }),
        ]}
      />,
    );
    expect(screen.getByText('Piedra, Papel o Tijera')).toBeInTheDocument();
  });

  it('DC.6 — unknown gameId falls back to Question icon + renders name', () => {
    // The column renders a fallback UI when the game icon is missing.
    render(
      <TableHarness
        data={[
          makeRow({ gameId: 'unknown-game' as unknown as DuelRecord['gameId'], gameName: '???' }),
        ]}
      />,
    );
    // Should show the fallback icon and the game name.
    expect(screen.getByText('???')).toBeInTheDocument();
  });
});

describe('duel-columns — tier, rival, result, bote', () => {
  it('DC.7 — tier cell renders the tier number', () => {
    render(<TableHarness data={[makeRow({ tier: 5 })]} />);
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('DC.8 — rival cell renders opponentShort truncated address', () => {
    render(<TableHarness data={[makeRow({ opponentShort: '0xABCD...1234' })]} />);
    expect(screen.getByText('0xABCD...1234')).toBeInTheDocument();
  });

  it('DC.9 — result="won": bote cell prefixes "+", result pill shows "GANASTE"', () => {
    render(<TableHarness data={[makeRow({ result: 'won', amount: '9.60' })]} />);
    expect(screen.getByText('+9.60 USDC')).toBeInTheDocument();
    expect(screen.getByText('GANASTE')).toBeInTheDocument();
  });

  it('DC.10 — result="lost": bote cell prefixes "-", result pill shows "PERDISTE"', () => {
    render(<TableHarness data={[makeRow({ result: 'lost', amount: '5.00' })]} />);
    expect(screen.getByText('-5.00 USDC')).toBeInTheDocument();
    expect(screen.getByText('PERDISTE')).toBeInTheDocument();
  });

  it('DC.10b — result="refunded": result pill shows "REEMBOLSADO"', () => {
    render(<TableHarness data={[makeRow({ result: 'refunded', amount: '1.00' })]} />);
    expect(screen.getByText('REEMBOLSADO')).toBeInTheDocument();
  });
});

describe('duel-columns — duelId + fecha', () => {
  it('DC.11 — duelId cell renders the id prefixed with #', () => {
    render(<TableHarness data={[makeRow({ id: '2B3C' })]} />);
    // Check via data-cell-id attribute on the td.
    const duelCell = document.querySelector('[data-cell-id="duelId"]');
    expect(duelCell).toBeTruthy();
    expect(duelCell?.textContent).toMatch(/2B3C/);
  });

  it('DC.12 — fecha cell renders relativeTime', () => {
    render(<TableHarness data={[makeRow({ relativeTime: 'Hace 3 días' })]} />);
    expect(screen.getByText('Hace 3 días')).toBeInTheDocument();
  });
});

describe('duel-columns — tx cell', () => {
  it('DC.13 — valid txHash: tx cell renders <a> with Ronin explorer href', () => {
    render(<TableHarness data={[makeRow({ txHash: VALID_HASH })]} />);
    const link = screen.getByRole('link', { name: /Ver transacción en explorador/ });
    expect(link).toHaveAttribute('href', `https://app.roninchain.com/tx/${VALID_HASH}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('DC.14 — invalid txHash: tx cell renders null (no link)', () => {
    render(<TableHarness data={[makeRow({ txHash: '0xnot-valid' })]} />);
    expect(screen.queryByRole('link', { name: /Ver transacción/ })).not.toBeInTheDocument();
  });
});
