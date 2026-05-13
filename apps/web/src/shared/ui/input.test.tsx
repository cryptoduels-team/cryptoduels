/**
 * Input tests — shadcn <input> primitive. Covers:
 *   - data-slot="input"
 *   - type prop is forwarded
 *   - className passthrough
 *   - native attrs pass through (value/onChange/disabled)
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Input } from '@/shared/ui/input';

describe('Input', () => {
  it('I.1 — renders <input data-slot="input">', () => {
    render(<Input aria-label="my-input" />);
    const el = screen.getByLabelText('my-input');
    expect(el.tagName).toBe('INPUT');
    expect(el).toHaveAttribute('data-slot', 'input');
  });

  it('I.2 — type prop is forwarded to the input element', () => {
    render(<Input type="email" aria-label="email" />);
    expect(screen.getByLabelText('email')).toHaveAttribute('type', 'email');
  });

  it('I.3 — className prop is merged', () => {
    render(<Input className="my-extra" aria-label="x" />);
    expect(screen.getByLabelText('x')).toHaveClass('my-extra');
  });

  it('I.4 — value + onChange are forwarded (controlled mode)', () => {
    const onChange = vi.fn();
    render(<Input aria-label="x" value="hello" onChange={onChange} />);
    const el = screen.getByLabelText('x') as HTMLInputElement;
    expect(el.value).toBe('hello');
    fireEvent.change(el, { target: { value: 'world' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('I.5 — disabled prop forwarded', () => {
    render(<Input disabled aria-label="x" />);
    expect(screen.getByLabelText('x')).toBeDisabled();
  });
});
