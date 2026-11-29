/**
 * TransactionList tests — render paths gated by isValidTxHash + empty state +
 * tanstack react-table integration. Uses REAL useReactTable (NOT mocked); pass
 * fixture, let the table do its thing, assert DOM result.
 *
 * Couples with transaction-columns via column defs. Both files are cohesive
 * (PR-coupled). transaction-columns is tested THROUGH this component because
 * the cell renderers are not exported standalone.
 */

import { coreRowModelsFeature, stockFeatures } from '@tanstack/react-table';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TransactionList, transactionListFeatures } from '@/wallet/balance/TransactionList';
import type { Transaction } from '@/wallet/data/transaction-types';

const VALID_TX_HASH = '0xabc123def456abc123def456abc123def456abc123def456abc123def456abc1' as const;
const VALID_TX_HASH_2 =
  '0xbcd234ef5678bcd234ef5678bcd234ef5678bcd234ef5678bcd234ef5678bcd2' as const;
const INVALID_TX_HASH = '0xnot-a-real-hash' as const;

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx-default',
    type: 'deposit',
    description: 'Default desc',
    amount: '10.00',
    relativeTime: 'Hace 1 hora',
    status: 'confirmed',
    txHash: VALID_TX_HASH,
    ...overrides,
  };
}

describe('TransactionList — empty state', () => {
  it('TL.1 — empty transactions renders the empty-state messaging, NO list items', () => {
    render(<TransactionList chainId={202601} transactions={[]} />);
    expect(screen.getByText('Sin transacciones aún')).toBeInTheDocument();
    expect(screen.getByText('Tu historial aparecerá aquí')).toBeInTheDocument();
    // No <li> rendered when empty.
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('TL.2 — empty transactions does NOT render the "Ver todo el historial" link', () => {
    render(<TransactionList chainId={202601} transactions={[]} />);
    expect(screen.queryByRole('link', { name: /Ver todo el historial/ })).not.toBeInTheDocument();
  });

  it('TL.3 — empty transactions still renders the "Transacciones" h2 heading, no kicker', () => {
    render(<TransactionList chainId={202601} transactions={[]} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Transacciones' })).toBeInTheDocument();
    expect(screen.queryByText('Actividad reciente')).not.toBeInTheDocument();
  });
});

describe('TransactionList — non-empty rendering', () => {
  it('TL.4 — renders one list item per transaction in the fixture', () => {
    const fixture: Transaction[] = [
      makeTx({ id: 'tx-1', txHash: VALID_TX_HASH }),
      makeTx({ id: 'tx-2', txHash: VALID_TX_HASH_2 }),
    ];
    render(<TransactionList chainId={202601} transactions={fixture} />);

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('TL.5 — renders "Ver todo el historial" link to /history when transactions present', () => {
    render(<TransactionList chainId={202601} transactions={[makeTx({})]} />);
    const link = screen.getByRole('link', { name: /Ver todo el historial/ });
    expect(link).toHaveAttribute('href', '/history');
  });
});

describe('TransactionList — txHash routing (valid vs invalid)', () => {
  it('TL.6 — valid txHash → row rendered as <a> with Ronin explorer href + target=_blank + rel=noopener noreferrer', () => {
    const fixture: Transaction[] = [
      makeTx({ id: 'tx-1', txHash: VALID_TX_HASH, description: 'Depósito' }),
    ];
    render(<TransactionList chainId={202601} transactions={fixture} />);

    const row = screen.getByLabelText(/Depósito — 10\.00 USDC/);
    expect(row.tagName).toBe('A');
    expect(row).toHaveAttribute(
      'href',
      `https://saigon-explorer.roninchain.com/tx/${VALID_TX_HASH}`,
    );
    expect(row).toHaveAttribute('target', '_blank');
    expect(row).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('TL.6b — a mainnet transaction links to the mainnet explorer', () => {
    // Bidirectional: the same component follows the chain it is given.
    const fixture: Transaction[] = [
      makeTx({ id: 'tx-1', txHash: VALID_TX_HASH, description: 'Depósito' }),
    ];
    render(<TransactionList chainId={2020} transactions={fixture} />);

    expect(screen.getByLabelText(/Depósito — 10.00 USDC/)).toHaveAttribute(
      'href',
      `https://app.roninchain.com/tx/${VALID_TX_HASH}`,
    );
  });

  it('TL.8 — unknown chain: a valid hash renders the <div> fallback, never a wrong link', () => {
    // Same reasoning as the malformed hash: a link to an explorer that never held
    // this transaction asserts a settlement on a chain where it did not happen.
    const fixture: Transaction[] = [
      makeTx({ id: 'tx-1', txHash: VALID_TX_HASH, description: 'Depósito' }),
    ];
    render(<TransactionList chainId={999_999_999} transactions={fixture} />);

    const row = screen.getByLabelText(/Depósito — 10.00 USDC/);
    expect(row.tagName).toBe('DIV');
    expect(row).not.toHaveAttribute('href');
  });

  it('TL.7 — invalid txHash → row rendered as <div> (no link, semantic-neutral container)', () => {
    // Closes R3 cross-model HIGH (85%): the previous `<section>` was HTML5-wrong
    // (section requires thematic heading + standalone content; a row is neither).
    // Fixed root-cause to <div> — the <li> parent already provides list semantics.
    const fixture: Transaction[] = [
      makeTx({ id: 'tx-1', txHash: INVALID_TX_HASH, description: 'Depósito' }),
    ];
    render(<TransactionList chainId={202601} transactions={fixture} />);

    const row = screen.getByLabelText(/Depósito — 10\.00 USDC/);
    expect(row.tagName).toBe('DIV');
    // No href attribute → not a link
    expect(row).not.toHaveAttribute('href');
  });
});

describe('transaction-columns — cell renderers (tested via real TransactionList render)', () => {
  it('TC.1 — deposit type → "+" sign prefix on amount cell', () => {
    render(
      <TransactionList
        chainId={202601}
        transactions={[makeTx({ type: 'deposit', amount: '50.00' })]}
      />,
    );
    expect(screen.getByText('+50.00 USDC')).toBeInTheDocument();
  });

  it('TC.2 — withdraw type → "-" sign prefix on amount cell', () => {
    render(
      <TransactionList
        chainId={202601}
        transactions={[makeTx({ type: 'withdraw', amount: '25.00' })]}
      />,
    );
    expect(screen.getByText('-25.00 USDC')).toBeInTheDocument();
  });

  it('TC.3 — win type → "+" sign prefix on amount cell', () => {
    render(
      <TransactionList chainId={202601} transactions={[makeTx({ type: 'win', amount: '9.60' })]} />,
    );
    expect(screen.getByText('+9.60 USDC')).toBeInTheDocument();
  });

  it('TC.4 — loss type → "-" sign prefix on amount cell', () => {
    render(
      <TransactionList
        chainId={202601}
        transactions={[makeTx({ type: 'loss', amount: '5.00' })]}
      />,
    );
    expect(screen.getByText('-5.00 USDC')).toBeInTheDocument();
  });

  it('TC.5 — pending status → "Pendiente" badge text rendered', () => {
    render(<TransactionList chainId={202601} transactions={[makeTx({ status: 'pending' })]} />);
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
  });

  it('TC.6 — confirmed status → "Confirmado" indicator (aria-label) rendered', () => {
    render(<TransactionList chainId={202601} transactions={[makeTx({ status: 'confirmed' })]} />);
    expect(screen.getByLabelText('Confirmado')).toBeInTheDocument();
  });

  it('TC.7 — description and relativeTime are both rendered in the row', () => {
    render(
      <TransactionList
        chainId={202601}
        transactions={[
          makeTx({ description: 'Victoria: Cara o cruz', relativeTime: 'Hace 3 horas' }),
        ]}
      />,
    );
    expect(screen.getByText('Victoria: Cara o cruz')).toBeInTheDocument();
    expect(screen.getByText('Hace 3 horas')).toBeInTheDocument();
  });
});

describe('TransactionList — tanstack v9 feature composition', () => {
  it('TL.9 — table features merge stockFeatures with coreRowModelsFeature (same composition as shared/ui/DataTable)', () => {
    // The repo's table pattern (DataTable.tsx DATASET_FEATURES) composes
    // stockFeatures + coreRowModelsFeature so getRowModel() carries its
    // explicit capability. TransactionList must follow the same composition
    // instead of passing bare stockFeatures.
    expect(transactionListFeatures).toMatchObject({ ...stockFeatures, ...coreRowModelsFeature });
  });

  it('TL.10 — merged features keep the full stock feature set', () => {
    expect(transactionListFeatures).toMatchObject(stockFeatures);
  });
});

// NOTE: there was a previous 4th 'tx' column in transaction-columns.tsx that
// rendered an explorer icon link inside the row. It was DEAD CODE:
// TransactionList.tsx only renders cells[0-2] and wraps the whole row in an <a>
// for valid hashes, so rendering cells[3] would have produced nested links.
// Removed in this PR (engram bugfix/transaction-columns-dead-tx-column).
// The explorer-link UX is delivered by the row wrapper in TransactionList,
// covered by TL.6 (valid txHash → row tagName === 'A').
