import { type ColumnDef, createColumnHelper, type stockFeatures } from '@tanstack/react-table';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { DataTable } from '@/shared/ui/DataTable';

// jsdom does no layout, so the virtualizer would measure a zero-height viewport
// and fall back to rendering every row. Give it a phone-sized scroll area so the
// window is what the test exercises.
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

// Design: HANDOFF-v2 section 6.4 — the history is designed for 10.000 rows and
// keeps about twenty of them in the DOM. These cases pin that promise on the
// component that has to keep it.
interface Row {
  name: string;
}

const col = createColumnHelper<typeof stockFeatures, Row>();
const columns: ColumnDef<typeof stockFeatures, Row>[] = [
  col.accessor('name', { header: 'Nombre', cell: (info) => info.getValue() }),
] as ColumnDef<typeof stockFeatures, Row>[];

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, index) => ({ name: `Duelo ${index}` }));
}

describe('DataTable — row windowing', () => {
  it('DV.1 — 10.000 rows: only a window reaches the DOM', () => {
    render(<DataTable columns={columns} data={makeRows(10_000)} virtualize viewportHeight={640} />);

    const rendered = screen.getAllByRole('row').length;
    // One header row plus the window; far below 10.000 and below a hundred.
    expect(rendered).toBeGreaterThan(1);
    expect(rendered).toBeLessThan(100);
    expect(screen.queryByText('Duelo 9999')).toBeNull();
  });

  it('DV.2 — without virtualize every row still renders', () => {
    render(<DataTable columns={columns} data={makeRows(120)} />);

    expect(screen.getByText('Duelo 119')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(121);
  });
});
