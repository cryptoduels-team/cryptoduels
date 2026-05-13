/**
 * Dialog family tests — Radix Dialog primitives wrapped with project styles.
 * Covers: data-slot wiring on all 10 sub-components, controlled open prop,
 * showCloseButton conditional rendering on DialogContent + DialogFooter,
 * className passthrough on styled sub-components.
 *
 * Radix Dialog uses Portal — the open content mounts on document.body, not in
 * the React render container. RTL `screen` queries the global DOM so portal
 * content is reachable normally.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from '@/shared/ui/dialog';

describe('Dialog — closed state', () => {
  it('DG.1 — Dialog open=false (default): no dialog content in the DOM', () => {
    render(
      <Dialog>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    expect(document.querySelector('[data-slot="dialog-content"]')).not.toBeInTheDocument();
    expect(document.querySelector('[data-slot="dialog-overlay"]')).not.toBeInTheDocument();
  });
});

describe('Dialog — open state (controlled)', () => {
  it('DG.2 — open=true: DialogContent + DialogOverlay are rendered with data-slots', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
          <DialogDescription>body</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeInTheDocument();
    expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeInTheDocument();
  });

  it('DG.3 — DialogTitle + DialogDescription render with their data-slots', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>The title</DialogTitle>
          <DialogDescription>The description</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByText('The title')).toHaveAttribute('data-slot', 'dialog-title');
    expect(screen.getByText('The description')).toHaveAttribute(
      'data-slot',
      'dialog-description',
    );
  });
});

describe('Dialog — DialogTrigger', () => {
  it('DG.4 — DialogTrigger renders a button with data-slot="dialog-trigger"', () => {
    render(
      <Dialog>
        <DialogTrigger>Open dialog</DialogTrigger>
      </Dialog>,
    );
    const trigger = screen.getByRole('button', { name: 'Open dialog' });
    expect(trigger).toHaveAttribute('data-slot', 'dialog-trigger');
  });
});

describe('Dialog — DialogContent showCloseButton branch', () => {
  it('DG.5 — DialogContent default (showCloseButton=true): renders X close + sr-only "Cerrar"', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>t</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    // The X-icon close lives inside a button with sr-only "Cerrar" label.
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeInTheDocument();
  });

  it('DG.6 — DialogContent showCloseButton=false: no X close rendered', () => {
    render(
      <Dialog open>
        <DialogContent showCloseButton={false}>
          <DialogTitle>t</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument();
  });
});

describe('Dialog — DialogHeader + DialogFooter', () => {
  it('DG.7 — DialogHeader renders <div data-slot="dialog-header">', () => {
    render(<DialogHeader>header content</DialogHeader>);
    const el = screen.getByText('header content');
    expect(el).toHaveAttribute('data-slot', 'dialog-header');
    expect(el.tagName).toBe('DIV');
  });

  it('DG.8 — DialogFooter renders <div data-slot="dialog-footer">', () => {
    render(<DialogFooter>footer content</DialogFooter>);
    const el = screen.getByText('footer content');
    expect(el).toHaveAttribute('data-slot', 'dialog-footer');
    expect(el.tagName).toBe('DIV');
  });

  it('DG.9 — DialogFooter showCloseButton=false (default): NO "Cerrar" button rendered', () => {
    // DialogFooter Cerrar branch is gated by `showCloseButton` AND must be
    // inside a Dialog Root to satisfy DialogPrimitive.Close's context. But the
    // negative branch just skips rendering, so a bare render is sufficient.
    render(<DialogFooter>x</DialogFooter>);
    expect(screen.queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument();
  });

  it('DG.10 — DialogFooter showCloseButton=true inside open Dialog: renders Button "Cerrar"', () => {
    render(
      <Dialog open>
        <DialogContent showCloseButton={false}>
          <DialogTitle>t</DialogTitle>
          <DialogFooter showCloseButton>some-content</DialogFooter>
        </DialogContent>
      </Dialog>,
    );
    // The DialogContent X-close is suppressed (showCloseButton=false on
    // DialogContent), so the only "Cerrar" comes from the DialogFooter branch.
    const cerrar = screen.getByRole('button', { name: 'Cerrar' });
    expect(cerrar).toBeInTheDocument();
    // Button variant=outline is wrapped via asChild → data-variant attr lives
    // on the rendered <button>.
    expect(cerrar).toHaveAttribute('data-variant', 'outline');
  });
});

describe('Dialog — className passthrough', () => {
  it('DG.11 — DialogOverlay className merged', () => {
    render(
      <Dialog open>
        <DialogPortal>
          <DialogOverlay className="my-overlay" />
        </DialogPortal>
      </Dialog>,
    );
    expect(document.querySelector('[data-slot="dialog-overlay"]')).toHaveClass('my-overlay');
  });

  it('DG.12 — DialogContent className merged', () => {
    render(
      <Dialog open>
        <DialogContent className="my-content">
          <DialogTitle>t</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    expect(document.querySelector('[data-slot="dialog-content"]')).toHaveClass('my-content');
  });

  it('DG.13 — DialogTitle + DialogDescription className merged', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle className="my-title">t</DialogTitle>
          <DialogDescription className="my-desc">d</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByText('t')).toHaveClass('my-title');
    expect(screen.getByText('d')).toHaveClass('my-desc');
  });

  it('DG.14 — DialogHeader + DialogFooter className merged', () => {
    render(
      <>
        <DialogHeader className="my-header">h</DialogHeader>
        <DialogFooter className="my-footer">f</DialogFooter>
      </>,
    );
    expect(screen.getByText('h')).toHaveClass('my-header');
    expect(screen.getByText('f')).toHaveClass('my-footer');
  });
});

describe('Dialog — DialogClose (standalone export)', () => {
  it('DG.15 — DialogClose inside open Dialog renders with data-slot="dialog-close"', () => {
    render(
      <Dialog open>
        <DialogContent showCloseButton={false}>
          <DialogTitle>t</DialogTitle>
          <DialogClose>custom close</DialogClose>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByText('custom close')).toHaveAttribute('data-slot', 'dialog-close');
  });
});
