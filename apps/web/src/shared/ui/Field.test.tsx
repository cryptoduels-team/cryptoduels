/**
 * Field — form field contract.
 *
 * The rules this pins: the label is programmatically associated with the
 * control, the message reaches assistive tech through aria-describedby, and an
 * error is announced as invalid (design/HANDOFF-v2.md §5: state is never
 * colour alone).
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Field } from './Field';

describe('Field — contract', () => {
  it('FD.1 — the label names the control and typing reaches it', async () => {
    render(<Field label="Importe" />);
    const input = screen.getByLabelText('Importe');
    await userEvent.type(input, '10');
    expect(input).toHaveValue('10');
  });

  it('FD.2 — a hint is described by the control', () => {
    render(<Field label="Importe" hint="Mínimo 1 USDC" />);
    expect(screen.getByLabelText('Importe')).toHaveAccessibleDescription('Mínimo 1 USDC');
  });

  it('FD.3 — an error replaces the hint, marks the field invalid and is described', () => {
    render(<Field label="Importe" hint="Mínimo 1 USDC" error="Saldo insuficiente" />);
    const input = screen.getByLabelText('Importe');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Saldo insuficiente');
    expect(screen.queryByText('Mínimo 1 USDC')).not.toBeInTheDocument();
  });

  it('FD.4 — a valid field is not marked invalid', () => {
    render(<Field label="Importe" />);
    expect(screen.getByLabelText('Importe')).not.toHaveAttribute('aria-invalid');
  });
});
