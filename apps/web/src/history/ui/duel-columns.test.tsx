/**
 * duel-columns tests — TanStack Table column definitions for the duel
 * history table. The columns are rendered through a minimal DataTable-like
 * shim so each cell renderer's branches are exercised (game icon fork,
 * unknown gameId fallback, won/lost styling, valid/invalid txHash, etc.).
 */

import { flexRender, stockFeatures, useTable } from '@tanstack/react-table';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DuelRecord } from '@/history/data/types';
import { duelColumns } from '@/history/ui/duel-columns';

const VALID_HASH = '0xabc123def456abc123def456abc123def456abc123def456abc123def456abc1' as const;

function makeRow(overrides: Partial<DuelRecord>): DuelRecord {
  return {
    id: 'duel-default',
    gameId: 'coin-flip',
    gameName: 'Cara o cruz',
    opponent: `0x${'0'.repeat(40)}`,
    opponentShort: '0xB2e1...4c7D',
    result: 'won',
    amount: '9.60',
    relativeTime: 'Hace 2 horas',
    txHash: VALID_HASH,
    ...overrides,
  };
}

function TableHarness({ data, chainId = 202601 }: { data: DuelRecord[]; chainId?: number }) {
  const table = useTable({
    features: stockFeatures,
    data,
    columns: duelColumns(chainId),
  });
  return (
    <table>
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

describe('duel-columns — game cell (known gameId)', () => {
  it('DC.1 — gameId="coin-flip": renders Coin icon + gameName "Cara o cruz"', () => {
    render(<TableHarness data={[makeRow({ gameId: 'coin-flip', gameName: 'Cara o cruz' })]} />);
    expect(screen.getByText('Cara o cruz')).toBeInTheDocument();
  });

  it('DC.2 — gameId="dice-roll": renders gameName "Lanza dados"', () => {
    render(<TableHarness data={[makeRow({ gameId: 'dice-roll', gameName: 'Lanza dados' })]} />);
    expect(screen.getByText('Lanza dados')).toBeInTheDocument();
  });

  it('DC.3 — gameId="higher-lower": renders gameName "Mayor o menor"', () => {
    render(
      <TableHarness data={[makeRow({ gameId: 'higher-lower', gameName: 'Mayor o menor' })]} />,
    );
    expect(screen.getByText('Mayor o menor')).toBeInTheDocument();
  });

  it('DC.4 — unknown gameId falls back to Question icon + warns via console (silent in test)', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
      <TableHarness
        data={[
          makeRow({ gameId: 'unknown-game' as unknown as DuelRecord['gameId'], gameName: '???' }),
        ]}
      />,
    );
    expect(screen.getByText('???')).toBeInTheDocument();
    expect(warnSpy).toHaveBeenCalled();
    const logged = warnSpy.mock.calls[0]?.[0] as string;
    expect(logged).toContain('"action":"unknown_game_id"');
    warnSpy.mockRestore();
  });
});

describe('duel-columns — opponent + amount + result cells', () => {
  it('DC.5 — opponent cell renders opponentShort truncated address', () => {
    render(<TableHarness data={[makeRow({ opponentShort: '0xABCD...1234' })]} />);
    expect(screen.getByText('0xABCD...1234')).toBeInTheDocument();
  });

  it('DC.6 — result="won": entryAmount cell prefixes "+", result cell "Victoria"', () => {
    render(<TableHarness data={[makeRow({ result: 'won', amount: '9.60' })]} />);
    expect(screen.getByText('+9.60 USDC')).toBeInTheDocument();
    expect(screen.getByText('Victoria')).toBeInTheDocument();
  });

  it('DC.7 — result="lost": entryAmount cell prefixes "-", result cell "Derrota"', () => {
    render(<TableHarness data={[makeRow({ result: 'lost', amount: '5.00' })]} />);
    expect(screen.getByText('-5.00 USDC')).toBeInTheDocument();
    expect(screen.getByText('Derrota')).toBeInTheDocument();
  });
});

describe('duel-columns — relativeTime + tx cells', () => {
  it('DC.8 — relativeTime cell renders the verbatim string from the row', () => {
    render(<TableHarness data={[makeRow({ relativeTime: 'Hace 3 días' })]} />);
    expect(screen.getByText('Hace 3 días')).toBeInTheDocument();
  });

  it('DC.9 — valid txHash: tx cell renders <a> with Ronin explorer href + target=_blank + rel=noopener', () => {
    render(<TableHarness data={[makeRow({ txHash: VALID_HASH })]} />);
    const link = screen.getByRole('link', { name: /Ver transacción en explorador/ });
    expect(link).toHaveAttribute('href', `https://saigon-explorer.roninchain.com/tx/${VALID_HASH}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('DC.9b — a mainnet duel links to the mainnet explorer', () => {
    render(<TableHarness chainId={2020} data={[makeRow({ txHash: VALID_HASH })]} />);

    expect(screen.getByRole('link', { name: /Ver transacción en explorador/ })).toHaveAttribute(
      'href',
      `https://app.roninchain.com/tx/${VALID_HASH}`,
    );
  });

  it('DC.11 — unknown chain: a valid hash renders no link rather than a wrong one', () => {
    // The point of taking the chain as data is that the wrong-network case is a test
    // and not an incident: a hash from a chain we do not know has no honest explorer.
    render(<TableHarness chainId={999_999_999} data={[makeRow({ txHash: VALID_HASH })]} />);

    // The row has to be there, or "no link" could mean "no row".
    expect(screen.getByText('Cara o cruz')).toBeInTheDocument();
    expect(screen.getByLabelText('Sin enlace al explorador')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ver transacción/ })).not.toBeInTheDocument();
  });

  it('DC.10 — invalid txHash: tx cell renders null (no link)', () => {
    render(<TableHarness data={[makeRow({ txHash: '0xnot-valid' })]} />);
    expect(screen.queryByRole('link', { name: /Ver transacción/ })).not.toBeInTheDocument();
  });
});
