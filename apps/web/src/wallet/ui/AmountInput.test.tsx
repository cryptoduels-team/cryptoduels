/**
 * AmountInput tests — handleChange gate + render variants + ARIA.
 *
 * The component delegates validation to `isValidAmountInput` (pure, covered by
 * P4.2 property tests on `amount-validator.ts`). These tests only assert the
 * COMPONENT contract: which inputs propagate via onChange, and what renders
 * when optional props vary.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AmountInput } from '@/wallet/ui/AmountInput';

describe('AmountInput', () => {
  it('AI.1 — renders label and sublabel when provided', () => {
    render(
      <AmountInput
        value=""
        onChange={() => {}}
        label="Cantidad"
        sublabel="Balance: 100 USDC"
      />,
    );

    expect(screen.getByText('Cantidad')).toBeInTheDocument();
    expect(screen.getByText('Balance: 100 USDC')).toBeInTheDocument();
  });

  it('AI.2 — uses default label "Cantidad" when label prop is omitted', () => {
    render(<AmountInput value="" onChange={() => {}} />);

    expect(screen.getByText('Cantidad')).toBeInTheDocument();
  });

  it('AI.3 — does NOT render label container when label is explicitly empty AND no sublabel', () => {
    const { container } = render(<AmountInput value="" onChange={() => {}} label="" />);

    // The label/sublabel header block conditionally renders only when label || sublabel
    // is truthy. With both falsy, the flex header div is absent.
    const labels = container.querySelectorAll('label');
    expect(labels.length).toBe(0);
  });

  it('AI.4 — renders only sublabel when label is empty but sublabel is set', () => {
    render(<AmountInput value="" onChange={() => {}} label="" sublabel="Sub only" />);

    expect(screen.getByText('Sub only')).toBeInTheDocument();
    // Label element must not be rendered when label prop is empty.
    expect(screen.queryByLabelText('Cantidad')).not.toBeInTheDocument();
  });

  it('AI.5 — handleChange propagates valid digit-only input via onChange', () => {
    const onChange = vi.fn();
    render(<AmountInput value="" onChange={onChange} />);

    const input = screen.getByLabelText('Monto en USDC') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '100' } });

    expect(onChange).toHaveBeenCalledWith('100');
  });

  it('AI.6 — handleChange propagates valid decimal input via onChange', () => {
    const onChange = vi.fn();
    render(<AmountInput value="" onChange={onChange} />);

    const input = screen.getByLabelText('Monto en USDC') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '100.55' } });

    expect(onChange).toHaveBeenCalledWith('100.55');
  });

  it('AI.7 — handleChange propagates empty string (field clearing)', () => {
    const onChange = vi.fn();
    render(<AmountInput value="50" onChange={onChange} />);

    const input = screen.getByLabelText('Monto en USDC') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '' } });

    expect(onChange).toHaveBeenCalledWith('');
  });

  it('AI.8 — handleChange rejects letters (does NOT call onChange)', () => {
    const onChange = vi.fn();
    render(<AmountInput value="" onChange={onChange} />);

    const input = screen.getByLabelText('Monto en USDC') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'abc' } });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('AI.9 — handleChange rejects more than two fractional digits', () => {
    const onChange = vi.fn();
    render(<AmountInput value="100.5" onChange={onChange} />);

    const input = screen.getByLabelText('Monto en USDC') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '100.555' } });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('AI.10 — value prop is bound to input element', () => {
    render(<AmountInput value="42.50" onChange={() => {}} />);

    const input = screen.getByLabelText('Monto en USDC') as HTMLInputElement;
    expect(input.value).toBe('42.50');
  });

  it('AI.11 — uses custom id when provided, default "amount-input" otherwise', () => {
    const { rerender } = render(
      <AmountInput value="" onChange={() => {}} id="deposit-amount" />,
    );
    expect(document.getElementById('deposit-amount')).not.toBeNull();

    rerender(<AmountInput value="" onChange={() => {}} />);
    expect(document.getElementById('amount-input')).not.toBeNull();
  });

  it('AI.12 — uses custom placeholder when provided, default "0.00" otherwise', () => {
    const { rerender } = render(<AmountInput value="" onChange={() => {}} placeholder="Cuánto" />);
    expect(screen.getByPlaceholderText('Cuánto')).toBeInTheDocument();

    rerender(<AmountInput value="" onChange={() => {}} />);
    expect(screen.getByPlaceholderText('0.00')).toBeInTheDocument();
  });

  it('AI.13 — input has inputMode="decimal" for mobile numeric keyboard', () => {
    render(<AmountInput value="" onChange={() => {}} />);

    const input = screen.getByLabelText('Monto en USDC') as HTMLInputElement;
    expect(input.inputMode).toBe('decimal');
  });
});
