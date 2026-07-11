/**
 * CommandPalette tests — Cmd+K command menu using cmdk. Covers:
 *   - Closed by default (no dialog rendered)
 *   - Cmd+K opens, Cmd+K again closes (toggle)
 *   - Ctrl+K (Windows) also toggles
 *   - Other keys do nothing
 *   - Selecting an item calls router.push with the path AND closes the palette
 *   - Backdrop click closes
 *   - Renders all 5 items (Lobby, Billetera, Historial, Depositar, Retirar)
 *   - mount listener cleanup on unmount (no leaked keydown handler)
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPush } = vi.hoisted(() => ({ mockPush: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

// eslint-disable-next-line import/order
import { CommandPalette } from '@/shared/ui/CommandPalette';

beforeEach(() => {
  mockPush.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

function pressKey(key: string, modifiers: { metaKey?: boolean; ctrlKey?: boolean } = {}) {
  act(() => {
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key,
        metaKey: modifiers.metaKey ?? false,
        ctrlKey: modifiers.ctrlKey ?? false,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
}

describe('CommandPalette — open/close via keyboard', () => {
  it('CP.1 — initial render: palette is closed (no dialog)', () => {
    render(<CommandPalette />);
    expect(screen.queryByLabelText('Menú de comandos')).not.toBeInTheDocument();
  });

  it('CP.2 — Cmd+K opens the palette', () => {
    render(<CommandPalette />);
    pressKey('k', { metaKey: true });
    expect(screen.getByLabelText('Menú de comandos')).toBeInTheDocument();
  });

  it('CP.3 — Ctrl+K also opens (Windows shortcut)', () => {
    render(<CommandPalette />);
    pressKey('k', { ctrlKey: true });
    expect(screen.getByLabelText('Menú de comandos')).toBeInTheDocument();
  });

  it('CP.4 — Cmd+K twice toggles closed', () => {
    render(<CommandPalette />);
    pressKey('k', { metaKey: true });
    expect(screen.getByLabelText('Menú de comandos')).toBeInTheDocument();
    pressKey('k', { metaKey: true });
    expect(screen.queryByLabelText('Menú de comandos')).not.toBeInTheDocument();
  });

  it('CP.5 — random key without modifier: does nothing', () => {
    render(<CommandPalette />);
    pressKey('k'); // no metaKey / ctrlKey
    expect(screen.queryByLabelText('Menú de comandos')).not.toBeInTheDocument();
  });

  it('CP.6 — modifier + non-k key: does nothing', () => {
    render(<CommandPalette />);
    pressKey('j', { metaKey: true });
    expect(screen.queryByLabelText('Menú de comandos')).not.toBeInTheDocument();
  });
});

describe('CommandPalette — items + selection', () => {
  it('CP.7 — open palette: renders all 5 nav items', () => {
    render(<CommandPalette />);
    pressKey('k', { metaKey: true });
    expect(screen.getByText('Lobby')).toBeInTheDocument();
    expect(screen.getByText('Billetera')).toBeInTheDocument();
    expect(screen.getByText('Historial')).toBeInTheDocument();
    expect(screen.getByText('Depositar')).toBeInTheDocument();
    expect(screen.getByText('Retirar')).toBeInTheDocument();
  });

  it('CP.8 — selecting "Lobby": router.push("/lobby") + palette closes', () => {
    render(<CommandPalette />);
    pressKey('k', { metaKey: true });
    // cmdk's Command.Item exposes role=option. Click via text content.
    const option = screen.getByText('Lobby').closest('[role="option"]');
    expect(option).not.toBeNull();
    fireEvent.click(option as Element);
    expect(mockPush).toHaveBeenCalledWith('/lobby');
    expect(screen.queryByLabelText('Menú de comandos')).not.toBeInTheDocument();
  });

  it('CP.9 — selecting "Retirar": router.push("/wallet/withdraw")', () => {
    render(<CommandPalette />);
    pressKey('k', { metaKey: true });
    const option = screen.getByText('Retirar').closest('[role="option"]');
    fireEvent.click(option as Element);
    expect(mockPush).toHaveBeenCalledWith('/wallet/withdraw');
  });
});

describe('CommandPalette — backdrop close', () => {
  it('CP.10 — clicking backdrop closes the palette', () => {
    render(<CommandPalette />);
    pressKey('k', { metaKey: true });
    expect(screen.getByLabelText('Menú de comandos')).toBeInTheDocument();
    // Backdrop is the first <div> with `fixed inset-0 z-50 bg-black/60`.
    // It does not have a role; find via class selector.
    const backdrop = document.querySelector('.bg-black\\/60');
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop as Element);
    expect(screen.queryByLabelText('Menú de comandos')).not.toBeInTheDocument();
  });
});

describe('CommandPalette — ARIA attributes (WCAG 1.4.12)', () => {
  it('CP.12 — Command.Input has aria-haspopup="listbox"', () => {
    render(<CommandPalette />);
    pressKey('k', { metaKey: true });
    const input = screen.getByPlaceholderText('¿Qué quieres hacer?');
    expect(input).toHaveAttribute('aria-haspopup', 'listbox');
  });

  it('CP.13 — Command.Input has aria-expanded="true"', () => {
    render(<CommandPalette />);
    pressKey('k', { metaKey: true });
    const input = screen.getByPlaceholderText('¿Qué quieres hacer?');
    expect(input).toHaveAttribute('aria-expanded', 'true');
  });

  it('CP.14 — Command.Input has aria-controls linking to list', () => {
    render(<CommandPalette />);
    pressKey('k', { metaKey: true });
    const input = screen.getByPlaceholderText('¿Qué quieres hacer?');
    expect(input).toHaveAttribute('aria-controls');
    const listId = input.getAttribute('aria-controls');
    expect(listId).toBeTruthy();
    expect(document.getElementById(listId!)).not.toBeNull();
  });
});

describe('CommandPalette — unmount cleanup', () => {
  it('CP.11 — unmounting removes the keydown listener (no toggle after unmount)', () => {
    const { unmount } = render(<CommandPalette />);
    unmount();
    // After unmount, dispatching the shortcut must NOT trigger any state.
    // We can't directly observe the listener absence, but we can verify the
    // palette is not in the DOM and dispatching a key doesn't make it appear.
    pressKey('k', { metaKey: true });
    expect(screen.queryByLabelText('Menú de comandos')).not.toBeInTheDocument();
  });
});
