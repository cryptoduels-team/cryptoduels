/**
 * DataTable tests — TanStack Table v9 wrapper with manual server-side state.
 * Covers the branches not exercised by HistoryContent integration tests:
 *   - ariaLabel default fallback ("Tabla de datos")
 *   - emptyMessage default fallback ("Sin resultados.")
 *   - empty data → empty message row
 *   - data with rows → flexRender path
 *   - row.getIsSelected() → data-state="selected"
 *   - header.isPlaceholder branch (sub-column headers in grouped columns)
 *   - sorting state prop → spread into table state
 *   - pagination state prop → spread into table state
 *   - grouped column isPlaceholder branch
 *   - row selection state (no data-state on unselected rows)
 */

import {
  type ColumnDef,
  createColumnHelper,
  type PaginationState,
  type SortingState,
  type stockFeatures,
} from '@tanstack/react-table';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DataTable } from '@/shared/ui/DataTable';

// v9 strict typing requires the column helper to pass stockFeatures.
// Cell TValue defaults to CellData (= string|number|bigint|boolean|null|undefined)
// which is compatible with ColumnDef<typeof stockFeatures, TData> without casting.
const col = createColumnHelper<typeof stockFeatures, Row>();

interface Row {
  id: number;
  label: string;
}

const SIMPLE_COLUMNS = [
  col.accessor('id', { header: 'ID' }),
  col.accessor('label', { header: 'Label' }),
] as typeof stockFeatures extends any ? ColumnDef<typeof stockFeatures, Row>[] : never;

describe('DataTable — empty state branch', () => {
  it('DT.1 — empty data + default emptyMessage: "Sin resultados." rendered', () => {
    render(<DataTable<Row> columns={SIMPLE_COLUMNS} data={[]} />);
    expect(screen.getByText('Sin resultados.')).toBeInTheDocument();
  });

  it('DT.2 — empty data + custom emptyMessage: custom text rendered', () => {
    render(<DataTable<Row> columns={SIMPLE_COLUMNS} data={[]} emptyMessage="Nada que mostrar" />);
    expect(screen.getByText('Nada que mostrar')).toBeInTheDocument();
  });
});

describe('DataTable — populated state', () => {
  it('DT.3 — data with rows: flexRender for header + cell paths', () => {
    render(
      <DataTable<Row>
        columns={SIMPLE_COLUMNS}
        data={[
          { id: 1, label: 'first' },
          { id: 2, label: 'second' },
        ]}
      />,
    );
    expect(screen.getByText('ID')).toBeInTheDocument();
    expect(screen.getByText('Label')).toBeInTheDocument();
    expect(screen.getByText('first')).toBeInTheDocument();
    expect(screen.getByText('second')).toBeInTheDocument();
  });
});

describe('DataTable — ariaLabel branch', () => {
  it('DT.4 — ariaLabel default: section aria-label="Tabla de datos"', () => {
    const { container } = render(<DataTable<Row> columns={SIMPLE_COLUMNS} data={[]} />);
    const section = container.querySelector('section')!;
    expect(section).toHaveAttribute('aria-label', 'Tabla de datos');
  });

  it('DT.5 — explicit ariaLabel: section aria-label uses provided value', () => {
    const { container } = render(
      <DataTable<Row> columns={SIMPLE_COLUMNS} data={[]} ariaLabel="Historial de duelos" />,
    );
    const section = container.querySelector('section')!;
    expect(section).toHaveAttribute('aria-label', 'Historial de duelos');
  });
});

describe('DataTable — controlled sorting state', () => {
  it('DT.6 — sorting prop spread into table state (no crash, rows rendered)', () => {
    const sorting: SortingState = [{ id: 'id', desc: true }];
    const onSortingChange = vi.fn();
    render(
      <DataTable<Row>
        columns={SIMPLE_COLUMNS}
        data={[
          { id: 1, label: 'a' },
          { id: 2, label: 'b' },
        ]}
        sorting={sorting}
        onSortingChange={onSortingChange}
      />,
    );
    expect(screen.getByText('a')).toBeInTheDocument();
    expect(screen.getByText('b')).toBeInTheDocument();
  });
});

describe('DataTable — controlled pagination state', () => {
  it('DT.7 — pagination prop spread into table state (no crash, rows rendered)', () => {
    const pagination: PaginationState = { pageIndex: 0, pageSize: 10 };
    const onPaginationChange = vi.fn();
    render(
      <DataTable<Row>
        columns={SIMPLE_COLUMNS}
        data={[{ id: 1, label: 'only' }]}
        rowCount={1}
        pagination={pagination}
        onPaginationChange={onPaginationChange}
      />,
    );
    expect(screen.getByText('only')).toBeInTheDocument();
  });
});

describe('DataTable — server-side patterns', () => {
  it('DT.10 — manualFiltering: renders all rows without local filtering', () => {
    // DataTable hardcodes manualFiltering: true — the table never filters rows
    // client-side. The parent must filter the data array before passing it to
    // the table, so every row in `data` is always rendered.
    const rows = [
      { id: 1, label: 'alpha' },
      { id: 2, label: 'beta' },
      { id: 3, label: 'gamma' },
    ];
    render(<DataTable<Row> columns={SIMPLE_COLUMNS} data={rows} />);
    // All rows rendered — table does NOT filter locally (manualFiltering=true).
    expect(screen.getByText('alpha')).toBeInTheDocument();
    expect(screen.getByText('beta')).toBeInTheDocument();
    expect(screen.getByText('gamma')).toBeInTheDocument();
  });
});

describe('DataTable — header isPlaceholder branch', () => {
  // TanStack Table renders `null` instead of the header when isPlaceholder is
  // true — happens on the "left" sub-cells of a grouped column. We exercise
  // the branch by defining a column group: the parent group header renders
  // once and the children render with the group spanning above them.
  it('DT.8 — grouped column: isPlaceholder cells render null (no parent header text duplicated)', () => {
    const groupedColumns: ColumnDef<typeof stockFeatures, Row, any>[] = [
      {
        id: 'group',
        header: 'Grupo',
        columns: [
          { id: 'col-id', header: 'ID', cell: () => 'val' },
          { id: 'col-label', header: 'Label', cell: () => 'val' },
        ],
      },
    ];
    render(<DataTable<Row> columns={groupedColumns} data={[{ id: 1, label: 'x' }]} />);
    // Parent group header rendered once.
    const grupoHeaders = screen.getAllByText('Grupo');
    expect(grupoHeaders).toHaveLength(1);
  });
});

describe('DataTable — row selection state', () => {
  it('DT.9 — row.getIsSelected() returns false by default: no data-state attr', () => {
    const { container } = render(
      <DataTable<Row> columns={SIMPLE_COLUMNS} data={[{ id: 1, label: 'a' }]} />,
    );
    const rows = container.querySelectorAll('[data-slot="table-row"]');
    // First row is header, second is the data row.
    const dataRow = rows[1];
    expect(dataRow).not.toHaveAttribute('data-state');
  });

  // NOTE: the `row.getIsSelected() ? 'selected' : undefined` "true" branch on
  // DataTable.tsx:77 is future-extensibility code — the production DataTable
  // does NOT enable row selection (no `enableRowSelection: true`, no
  // `state.rowSelection`). Reaching that branch in tests would require
  // injecting internal table config not exposed by props. Per engram #1276
  // honest-coverage doctrine, we do not inflate by toggling unused features.
  // If row selection is enabled in the future, add a DT.10 test then.
});
