import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// Mock useFormStatus — jsdom can't trigger real form action pending state
const mockUseFormStatus = vi.hoisted(() => vi.fn().mockReturnValue({ pending: false }));
vi.mock('react-dom', () => ({
  ...vi.importActual('react-dom'),
  useFormStatus: () => mockUseFormStatus(),
}));

import { PendingButton } from './PendingButton';

describe('PendingButton', () => {
  it('PB.1 — renders children when not pending', () => {
    mockUseFormStatus.mockReturnValue({ pending: false });
    render(
      <form action={() => {}}>
        <PendingButton type="submit">Enviar</PendingButton>
      </form>,
    );
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveTextContent('Enviar');
  });

  it('PB.2 — is disabled + aria-busy when form is pending', () => {
    mockUseFormStatus.mockReturnValue({ pending: true });
    render(
      <form action={() => {}}>
        <PendingButton type="submit">Enviar</PendingButton>
      </form>,
    );
    const btn = screen.getByRole('button', { name: /enviar/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
  });

  it('PB.3 — shows spinner icon when pending', () => {
    mockUseFormStatus.mockReturnValue({ pending: true });
    render(
      <form action={() => {}}>
        <PendingButton type="submit">Enviar</PendingButton>
      </form>,
    );
    const btn = screen.getByRole('button', { name: /enviar/i });
    expect(btn.querySelector('svg')).toBeInTheDocument();
  });

  it('PB.4 — passes through extra props to the button', () => {
    mockUseFormStatus.mockReturnValue({ pending: false });
    render(
      <form action={() => {}}>
        <PendingButton type="submit" className="custom-class" data-testid="my-btn">
          Enviar
        </PendingButton>
      </form>,
    );
    const btn = screen.getByTestId('my-btn');
    expect(btn).toHaveClass('custom-class');
  });

  it('PB.5 — respects external disabled prop even when not pending', () => {
    mockUseFormStatus.mockReturnValue({ pending: false });
    render(
      <form action={() => {}}>
        <PendingButton type="submit" disabled>
          Enviar
        </PendingButton>
      </form>,
    );
    expect(screen.getByRole('button')).toBeDisabled();
  });
});
