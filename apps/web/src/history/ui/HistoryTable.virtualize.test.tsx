/**
 * HistoryTable — virtualization windowing test.
 *
 * HT.V — when virtualize is true the table only renders a small window
 * of rows regardless of data size (design HANDOFF-v2 §6.4).
 */

import { createColumnHelper, type stockFeatures } from '@tanstack/react-table';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { HistoryTable } from '@/history/ui/HistoryTable';

const VIEWPORT_HEIGHT = 640;

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get: () => VIEWPORT_HEIGHT,
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => VIEWPORT_HEIGHT,
  });
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({
      width: 800,
      height: VIEWPORT_HEIGHT,
      top: 0,
      left: 0,
      bottom: VIEWPORT_HEIGHT,
      right: 800,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
});

interface Row {
  id: string;
  name: string;
}

const col = createColumnHelper<typeof stockFeatures, Row>();
const columns = [col.accessor('name', { header: 'Nombre' })] as Parameters<
  typeof HistoryTable
>['0']['columnDefinitions'];

function makeRows(count: number): readonly Row[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `row-${index}`,
    name: `Duelo ${index}`,
  }));
}

describe('HistoryTable — row windowing', () => {
  it('HT.V.1 — 10 000 rows: only a window reaches the DOM (< 100 rows)', () => {
    render(
      <HistoryTable
        data={makeRows(10_000)}
        columnDefinitions={columns}
        rowCount={10_000}
        sorting={[]}
        pagination={{ pageIndex: 0, pageSize: 10 }}
        virtualize
      />,
    );

    const rendered = screen.getAllByRole('row').length;
    // Header row + window; far below 10 000 and below a hundred.
    expect(rendered).toBeGreaterThan(1);
    expect(rendered).toBeLessThan(100);
    // Last row should not be rendered.
    expect(screen.queryByText('Duelo 9999')).toBeNull();
  });

  it('HT.V.2 — without virtualize every row still renders', () => {
    render(
      <HistoryTable
        data={makeRows(120)}
        columnDefinitions={columns}
        rowCount={120}
        sorting={[]}
        pagination={{ pageIndex: 0, pageSize: 10 }}
      />,
    );

    expect(screen.getByText('Duelo 119')).toBeInTheDocument();
    // All rows rendered (header group + 120 data + 1 footer). The extra
    // header wrapper <tr> from the existing TableHeader structure is expected.
    const rows = screen.getAllByRole('row');
    expect(rows.length).toBeGreaterThanOrEqual(120);
  });

  it('HT.V.3 — footer shows "Mostrando" text', () => {
    render(
      <HistoryTable
        data={makeRows(5)}
        columnDefinitions={columns}
        rowCount={5}
        sorting={[]}
        pagination={{ pageIndex: 0, pageSize: 10 }}
      />,
    );
    expect(screen.getByText(/Mostrando \d+ de \d+/)).toBeInTheDocument();
  });
});
