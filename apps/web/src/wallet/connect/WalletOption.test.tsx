/**
 * WalletOption tests — presentational button for the connect modal. The
 * component is pure (no hooks, no state, no async). Tests focus on:
 *
 *  - Rendering the name + description + aria-label correctly so screen-readers
 *    can announce the option ("Conectar con Ronin Wallet").
 *  - Click forwarding when enabled.
 *  - `disabled` short-circuit — both the DOM attribute AND the onClick gate.
 *  - Variant prop (`muted`) flowing into the DOM in observable ways.
 *  (The `badge` prop was removed in the R1/R2 review round of PR #1773: its
 *  only production caller stopped passing it, leaving dead API pinned by its
 *  own tests. Flavor badges without real state are also U9 slop.)
 *
 * Framer-motion's `m.button` is rewired to a plain `<button>` via the
 * vitest.config.ts resolve alias; tests treat it as a regular button.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { WalletOption } from '@/wallet/connect/WalletOption';

function renderOption(overrides: Partial<Parameters<typeof WalletOption>[0]> = {}) {
  const onClick = vi.fn();
  const utils = render(
    <WalletOption
      name="Ronin Wallet"
      description="Extensión de navegador"
      icon={<span data-testid="ronin-icon">icon</span>}
      iconBg="rgb(0, 128, 64)"
      onClick={onClick}
      {...overrides}
    />,
  );
  return { onClick, ...utils };
}

describe('WalletOption — render contract', () => {
  it('WO.1 — renders the name, description, and aria-label "Conectar con {name}"', () => {
    renderOption({ name: 'Ronin Wallet', description: 'Extensión de navegador' });
    expect(screen.getByText('Ronin Wallet')).toBeInTheDocument();
    expect(screen.getByText('Extensión de navegador')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' })).toBeInTheDocument();
  });

  it('WO.2 — renders the icon child node', () => {
    renderOption({ icon: <span data-testid="custom-icon">★</span> });
    expect(screen.getByTestId('custom-icon')).toBeInTheDocument();
  });

  it('WO.3 — applies iconBg via inline style on the icon container', () => {
    renderOption({ iconBg: 'rgb(0, 128, 64)' });
    const iconContainer = screen.getByTestId('ronin-icon').parentElement;
    expect(iconContainer).toHaveStyle({ backgroundColor: 'rgb(0, 128, 64)' });
  });
});

describe('WalletOption — no flavor badge (U9)', () => {
  it('WO.4 — no badge slot exists; render anchor + absence guard', () => {
    // Type-level: passing badge is a TS error. Presence anchor first, so the
    // absence assertion cannot pass vacuously on an empty render.
    renderOption({});
    expect(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' })).toBeInTheDocument();
    expect(screen.queryByText('NUEVO')).not.toBeInTheDocument();
  });
});

describe('WalletOption — onClick wiring', () => {
  it('WO.6 — clicking an enabled option invokes onClick exactly once', async () => {
    const user = userEvent.setup();
    const { onClick } = renderOption({ disabled: false });
    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('WO.7 — disabled button has the native `disabled` DOM attribute (not class-only)', () => {
    // R3 cross-model MEDIUM (M2): css: false in vitest hides Tailwind
    // pointer-events-none enforcement; toBeDisabled() also accepts
    // aria-disabled. Pin the NATIVE attribute explicitly so a future
    // refactor that drops `disabled={disabled}` and relies on the class
    // alone breaks this test (screen-reader contract for WCAG 2.2).
    renderOption({ disabled: true });
    const btn = screen.getByRole('button', { name: 'Conectar con Ronin Wallet' });
    expect(btn).toHaveAttribute('disabled');
    expect(btn).toBeDisabled();
  });

  it('WO.8 — disabled button does NOT invoke onClick on click attempt', async () => {
    const user = userEvent.setup();
    const { onClick } = renderOption({ disabled: true });
    const btn = screen.getByRole('button', { name: 'Conectar con Ronin Wallet' });
    await user.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('WO.9 — disabled defaults to false (omitted prop = clickable)', async () => {
    const user = userEvent.setup();
    const { onClick } = renderOption({}); // no `disabled` passed
    await user.click(screen.getByRole('button', { name: 'Conectar con Ronin Wallet' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('WalletOption — muted vs default variant', () => {
  it('WO.10 — muted=false (default): root button has data-variant="default"', () => {
    // R3 cross-model MEDIUM (M1) + engram #1264: query the semantic data
    // attribute instead of locking implementation classNames. The variant
    // choice is observable via `data-variant` on the root button; renaming
    // a color token in the design system no longer breaks this test.
    renderOption({ muted: false });
    const btn = screen.getByRole('button', { name: 'Conectar con Ronin Wallet' });
    expect(btn).toHaveAttribute('data-variant', 'default');
  });

  it('WO.11 — muted=true: root button has data-variant="muted"', () => {
    renderOption({ muted: true });
    const btn = screen.getByRole('button', { name: 'Conectar con Ronin Wallet' });
    expect(btn).toHaveAttribute('data-variant', 'muted');
  });

  it('WO.12 — muted defaults to false when prop is omitted', () => {
    renderOption({}); // muted not passed
    const btn = screen.getByRole('button', { name: 'Conectar con Ronin Wallet' });
    expect(btn).toHaveAttribute('data-variant', 'default');
  });
});
