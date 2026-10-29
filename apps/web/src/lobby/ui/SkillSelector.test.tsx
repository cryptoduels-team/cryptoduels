import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SkillSelector } from './SkillSelector';

/**
 * SkillSelector — the per-game skill queue entry (L6 / SPEC §5).
 *
 * Contract: chess and pong are radios with toggle semantics (clicking the
 * selected game deselects it and removes the CTA), the CTA label names the
 * selected game, and the CTA stays disabled until a tier is picked.
 */
describe('SkillSelector', () => {
  function setup(selectedTierId: number | null = 1, disabled?: boolean) {
    const onNavigate = vi.fn();
    render(
      <SkillSelector onNavigate={onNavigate} selectedTierId={selectedTierId} disabled={disabled} />,
    );
    return { onNavigate };
  }

  it('SS.1 — renders both skill games as unchecked radios and no CTA', () => {
    setup();

    expect(screen.getByRole('radio', { name: 'Ajedrez' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('radio', { name: 'Pong' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('button', { name: /Buscar duelo/ })).not.toBeInTheDocument();
  });

  it('SS.2 — selecting a game reveals the CTA labelled with that game', async () => {
    const user = userEvent.setup();
    const { onNavigate } = setup();

    await user.click(screen.getByRole('radio', { name: 'Ajedrez' }));
    expect(screen.getByRole('radio', { name: 'Ajedrez' })).toHaveAttribute('aria-checked', 'true');

    const cta = screen.getByRole('button', { name: /Buscar duelo · Ajedrez/ });
    await user.click(cta);
    expect(onNavigate).toHaveBeenCalledWith(3, 1);
  });

  it('SS.3 — the CTA label follows the selected game (Pong, not a hardcoded Ajedrez)', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('radio', { name: 'Pong' }));
    expect(screen.getByRole('button', { name: /Buscar duelo · Pong/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Buscar duelo · Ajedrez/ }),
    ).not.toBeInTheDocument();
  });

  it('SS.4 — clicking the selected game deselects it and hides the CTA', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('radio', { name: 'Ajedrez' }));
    await user.click(screen.getByRole('radio', { name: 'Ajedrez' }));
    expect(screen.getByRole('radio', { name: 'Ajedrez' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('button', { name: /Buscar duelo/ })).not.toBeInTheDocument();
  });

  it('SS.5 — switching games moves the selection instead of deselecting', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('radio', { name: 'Ajedrez' }));
    await user.click(screen.getByRole('radio', { name: 'Pong' }));
    expect(screen.getByRole('radio', { name: 'Ajedrez' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('radio', { name: 'Pong' })).toHaveAttribute('aria-checked', 'true');
  });

  it('SS.6 — no tier selected: CTA renders but stays disabled', async () => {
    const user = userEvent.setup();
    setup(null);

    await user.click(screen.getByRole('radio', { name: 'Ajedrez' }));
    const cta = screen.getByRole('button', { name: /Buscar duelo/ });
    expect(cta).toBeDisabled();
  });

  it('SS.7 — disabled prop disables the radios and the CTA', async () => {
    const user = userEvent.setup();
    setup(1, true);

    expect(screen.getByRole('radio', { name: 'Ajedrez' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Pong' })).toBeDisabled();
    // No selection possible while disabled → no CTA appears
    await user.click(screen.getByRole('radio', { name: 'Ajedrez' }));
    expect(screen.queryByRole('button', { name: /Buscar duelo/ })).not.toBeInTheDocument();
  });
});
