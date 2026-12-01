/**
 * ScrollToButton — render contract plus one rule: the journey to the target
 * honours the user's motion preference. The travel itself belongs to
 * `@/shared/motion/smooth-scroll` and is covered there, so this file only proves the
 * button asks for it and that a missing target does nothing.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScrollToButton } from '@/landing/ScrollToButton';

function stubReducedMotion(reduce: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: reduce && query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function stubTarget(id: string, top: number) {
  const target = document.createElement('div');
  target.id = id;
  target.getBoundingClientRect = () => ({ top }) as DOMRect;
  document.body.append(target);
  return target;
}

describe('ScrollToButton', () => {
  let scrollTo: ReturnType<typeof vi.fn>;
  const cleanup: HTMLElement[] = [];

  beforeEach(() => {
    scrollTo = vi.fn();
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      writable: true,
      value: scrollTo,
    });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0, writable: true });
  });

  afterEach(() => {
    for (const node of cleanup.splice(0)) node.remove();
    delete document.documentElement.dataset.reduceMotion;
    vi.restoreAllMocks();
  });

  it('STB.1 — renders a type="button" with children, className and style passthrough', () => {
    render(
      <ScrollToButton targetId="x" className="extra" style={{ color: 'red' }}>
        click me
      </ScrollToButton>,
    );
    const btn = screen.getByRole('button', { name: 'click me' });
    expect(btn).toHaveAttribute('type', 'button');
    expect(btn).toHaveClass('extra');
    expect(btn).toHaveStyle({ color: 'rgb(255, 0, 0)' });
  });

  it('STB.2 — scrolls smoothly to the target offset', async () => {
    cleanup.push(stubTarget('target-section', 500));
    stubReducedMotion(false);

    render(<ScrollToButton targetId="target-section">go</ScrollToButton>);
    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 500, behavior: 'smooth' });
  });

  it('STB.3 — jumps instead of travelling when the user asked for less motion', async () => {
    cleanup.push(stubTarget('target-section', 500));
    stubReducedMotion(true);

    render(<ScrollToButton targetId="target-section">go</ScrollToButton>);
    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 500, behavior: 'auto' });
  });

  it('STB.4 — a missing target does nothing', async () => {
    stubReducedMotion(false);

    render(<ScrollToButton targetId="does-not-exist">go</ScrollToButton>);
    await userEvent.click(screen.getByRole('button', { name: 'go' }));

    expect(scrollTo).not.toHaveBeenCalled();
  });
});
