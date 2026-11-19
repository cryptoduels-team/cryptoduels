/**
 * PongForfeitButton tests — two-step forfeit. UI-only confirm flag.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PongForfeitButton } from '@/games/pong/PongForfeitButton';

describe('PongForfeitButton', () => {
  it('PFB.1 — confirmForfeit=false: button text "Rendirse"', () => {
    render(<PongForfeitButton confirmForfeit={false} onForfeit={vi.fn()} />);
    expect(screen.getByRole('button')).toHaveTextContent('Rendirse');
  });

  it('PFB.2 — confirmForfeit=true: button text "¿Seguro?"', () => {
    render(<PongForfeitButton confirmForfeit onForfeit={vi.fn()} />);
    expect(screen.getByRole('button')).toHaveTextContent('¿Seguro?');
  });

  it('PFB.3 — click invokes onForfeit', async () => {
    const onForfeit = vi.fn();
    render(<PongForfeitButton confirmForfeit={false} onForfeit={onForfeit} />);
    await userEvent.click(screen.getByRole('button'));
    expect(onForfeit).toHaveBeenCalledTimes(1);
  });
});
