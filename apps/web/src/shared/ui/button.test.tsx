/**
 * Button tests — shadcn button primitive with CVA variants. Covers:
 *   - data-slot + data-variant + data-size attrs (semantic over className)
 *   - all 6 variants (default/destructive/outline/secondary/ghost/link)
 *   - all 8 sizes (default/xs/sm/lg/icon/icon-xs/icon-sm/icon-lg)
 *   - asChild Slot.Root branch (renders <a> with button slot)
 *   - onClick + disabled
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '@/shared/ui/button';

describe('Button — render contract', () => {
  it('BT.1 — default: <button data-slot="button" data-variant="default" data-size="default">', () => {
    render(<Button>x</Button>);
    const el = screen.getByRole('button', { name: 'x' });
    expect(el).toHaveAttribute('data-slot', 'button');
    expect(el).toHaveAttribute('data-variant', 'default');
    expect(el).toHaveAttribute('data-size', 'default');
  });

  it.each([['destructive'], ['outline'], ['secondary'], ['ghost'], ['link']])(
    'BT.2 — variant=%s sets data-variant',
    (variant) => {
      render(<Button variant={variant as 'destructive'}>x</Button>);
      expect(screen.getByRole('button', { name: 'x' })).toHaveAttribute('data-variant', variant);
    },
  );

  it.each([['xs'], ['sm'], ['lg'], ['icon'], ['icon-xs'], ['icon-sm'], ['icon-lg']])(
    'BT.3 — size=%s sets data-size',
    (size) => {
      render(<Button size={size as 'sm'}>x</Button>);
      expect(screen.getByRole('button', { name: 'x' })).toHaveAttribute('data-size', size);
    },
  );

  it('BT.4 — className prop is merged', () => {
    render(<Button className="extra-x">x</Button>);
    expect(screen.getByRole('button', { name: 'x' })).toHaveClass('extra-x');
  });
});

describe('Button — interaction', () => {
  it('BT.5 — onClick fires on click', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>x</Button>);
    await userEvent.click(screen.getByRole('button', { name: 'x' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('BT.6 — disabled: onClick does NOT fire', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        x
      </Button>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'x' }));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('Button — asChild Slot branch', () => {
  // Raw <a> in BT.7 is intentional: this test exercises the asChild Slot.Root contract on a generic anchor primitive, NOT Next.js routing. Suppression below keeps the linter from misreading test intent as a missing <Link>.
  it('BT.7 — asChild=true with <a> child: renders <a> with button data-slot', () => {
    render(
      <Button asChild>
        {/* react-doctor-disable-next-line react-doctor/nextjs-no-a-element */}
        <a href="/somewhere">link-btn</a>
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'link-btn' });
    expect(link).toHaveAttribute('data-slot', 'button');
    expect(link).toHaveAttribute('href', '/somewhere');
  });
});
