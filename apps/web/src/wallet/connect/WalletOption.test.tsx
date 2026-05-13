/**
 * WalletOption tests — presentational button for the connect modal. The
 * component is pure (no hooks, no state, no async). Tests focus on:
 *
 *  - Rendering the name + description + aria-label correctly so screen-readers
 *    can announce the option ("Conectar con Ronin Wallet").
 *  - Click forwarding when enabled.
 *  - `disabled` short-circuit — both the DOM attribute AND the onClick gate.
 *  - Variant props (`badge`, `muted`) flowing into the DOM in observable ways.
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

describe('WalletOption — badge variants', () => {
  it('WO.4 — renders badge text when `badge` prop is provided', () => {
    renderOption({ badge: 'NUEVO' });
    expect(screen.getByText('NUEVO')).toBeInTheDocument();
  });

  it('WO.5 — does NOT render badge when `badge` prop is undefined', () => {
    renderOption({ badge: undefined });
    // The only badge string in the fixture is "NUEVO" — guard against accidental
    // rendering of the badge span when no badge prop was passed.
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

  it('WO.7 — disabled button has the disabled DOM attribute', () => {
    renderOption({ disabled: true });
    const btn = screen.getByRole('button', { name: 'Conectar con Ronin Wallet' });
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
  it('WO.10 — muted=false (default): name uses text-foreground class', () => {
    renderOption({ muted: false });
    // The variant choice is exposed via classNames on the name span (no
    // data-state on this component — would require productive change). We
    // assert the discriminator className to lock in the conditional branch.
    const nameSpan = screen.getByText('Ronin Wallet');
    expect(nameSpan.className).toContain('text-foreground');
    expect(nameSpan.className).not.toContain('text-text-secondary');
  });

  it('WO.11 — muted=true: name uses text-text-secondary class', () => {
    renderOption({ muted: true });
    const nameSpan = screen.getByText('Ronin Wallet');
    expect(nameSpan.className).toContain('text-text-secondary');
    expect(nameSpan.className).not.toContain('text-foreground');
  });

  it('WO.12 — muted=true: arrow icon uses text-text-dimmed class', () => {
    const { container } = renderOption({ muted: true });
    // The arrow is the only Phosphor svg in the rendered output (icon prop is
    // a plain <span data-testid> in the test). Query through the svg.
    const arrows = container.querySelectorAll('svg');
    expect(arrows.length).toBe(1);
    expect(arrows[0].getAttribute('class')).toContain('text-text-dimmed');
  });
});
