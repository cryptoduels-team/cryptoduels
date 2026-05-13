/**
 * Table family tests — 8 shadcn primitives that wrap native table elements
 * with data-slot attrs + Tailwind classes. Pure render contract:
 *   - Each sub-component renders the right HTML tag
 *   - Each sub-component sets its data-slot attribute
 *   - className prop is merged onto the rendered element
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui/table';

describe('Table — root', () => {
  it('TBL.1 — Table renders <table data-slot="table"> wrapped in a container <div>', () => {
    const { container } = render(
      <Table>
        <tbody>
          <tr>
            <td>cell</td>
          </tr>
        </tbody>
      </Table>,
    );
    const table = container.querySelector('[data-slot="table"]')!;
    expect(table.tagName).toBe('TABLE');
    const wrap = container.querySelector('[data-slot="table-container"]')!;
    expect(wrap.tagName).toBe('DIV');
    expect(wrap).toContainElement(table as HTMLElement);
  });

  it('TBL.2 — Table className is merged onto the <table>', () => {
    const { container } = render(
      <Table className="my-table">
        <tbody>
          <tr>
            <td>x</td>
          </tr>
        </tbody>
      </Table>,
    );
    expect(container.querySelector('[data-slot="table"]')).toHaveClass('my-table');
  });
});

describe('Table — sub-components data-slot wiring', () => {
  it.each([
    ['table-header', 'THEAD', TableHeader],
    ['table-body', 'TBODY', TableBody],
    ['table-footer', 'TFOOT', TableFooter],
    ['table-row', 'TR', TableRow],
    ['table-head', 'TH', TableHead],
    ['table-cell', 'TD', TableCell],
    ['table-caption', 'CAPTION', TableCaption],
  ])('TBL.3 — %s renders <%s data-slot="%s">', (slot, tagName, Comp) => {
    // Wrap each sub-component in a valid HTML tree to satisfy table semantics.
    const renderWith = () => {
      if (slot === 'table-header' || slot === 'table-body' || slot === 'table-footer') {
        return render(
          <table>
            <Comp>
              <tr>
                <td>cell</td>
              </tr>
            </Comp>
          </table>,
        );
      }
      if (slot === 'table-row') {
        return render(
          <table>
            <tbody>
              <Comp>
                <td>cell</td>
              </Comp>
            </tbody>
          </table>,
        );
      }
      if (slot === 'table-head') {
        return render(
          <table>
            <thead>
              <tr>
                <Comp>head</Comp>
              </tr>
            </thead>
          </table>,
        );
      }
      if (slot === 'table-cell') {
        return render(
          <table>
            <tbody>
              <tr>
                <Comp>cell</Comp>
              </tr>
            </tbody>
          </table>,
        );
      }
      // table-caption
      return render(
        <table>
          <Comp>cap</Comp>
          <tbody>
            <tr>
              <td>x</td>
            </tr>
          </tbody>
        </table>,
      );
    };
    const { container } = renderWith();
    const el = container.querySelector(`[data-slot="${slot}"]`)!;
    expect(el).toBeInTheDocument();
    expect(el.tagName).toBe(tagName);
  });

  it.each([
    ['table-header', TableHeader],
    ['table-body', TableBody],
    ['table-footer', TableFooter],
    ['table-row', TableRow],
    ['table-head', TableHead],
    ['table-cell', TableCell],
    ['table-caption', TableCaption],
  ])('TBL.4 — %s className is merged', (slot, Comp) => {
    const renderWith = () => {
      if (slot === 'table-header' || slot === 'table-body' || slot === 'table-footer') {
        return render(
          <table>
            <Comp className="extra-x">
              <tr>
                <td>cell</td>
              </tr>
            </Comp>
          </table>,
        );
      }
      if (slot === 'table-row') {
        return render(
          <table>
            <tbody>
              <Comp className="extra-x">
                <td>cell</td>
              </Comp>
            </tbody>
          </table>,
        );
      }
      if (slot === 'table-head') {
        return render(
          <table>
            <thead>
              <tr>
                <Comp className="extra-x">head</Comp>
              </tr>
            </thead>
          </table>,
        );
      }
      if (slot === 'table-cell') {
        return render(
          <table>
            <tbody>
              <tr>
                <Comp className="extra-x">cell</Comp>
              </tr>
            </tbody>
          </table>,
        );
      }
      return render(
        <table>
          <Comp className="extra-x">cap</Comp>
          <tbody>
            <tr>
              <td>x</td>
            </tr>
          </tbody>
        </table>,
      );
    };
    const { container } = renderWith();
    expect(container.querySelector(`[data-slot="${slot}"]`)).toHaveClass('extra-x');
  });
});

describe('Table — content rendering', () => {
  it('TBL.5 — TableCaption text appears in the DOM', () => {
    render(
      <table>
        <TableCaption>my caption</TableCaption>
        <tbody>
          <tr>
            <td>x</td>
          </tr>
        </tbody>
      </table>,
    );
    expect(screen.getByText('my caption')).toBeInTheDocument();
  });

  it('TBL.6 — TableFooter children render', () => {
    render(
      <table>
        <TableFooter>
          <tr>
            <td>footer-cell</td>
          </tr>
        </TableFooter>
      </table>,
    );
    expect(screen.getByText('footer-cell')).toBeInTheDocument();
  });
});
