/**
 * Input tests — shadcn <input> primitive. Covers:
 *   - data-slot="input"
 *   - type prop is forwarded
 *   - className passthrough
 *   - native attrs pass through (value/onChange/disabled)
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

/**
 * Simulate a full value change on a controlled <input> by dispatching native
 * change event. userEvent.type() fires per-keystroke events that interact
 * unpredictably with React-controlled inputs in jsdom; fireEvent.change
 * directly invokes the onChange handler with the specified value.
 */
function changeInput(input: HTMLInputElement, value: string) {
  Object.defineProperty(input, 'value', { value, writable: true });
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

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
    changeInput(el, 'world');
    expect(onChange).toHaveBeenCalled();
  });

  it('I.5 — disabled prop forwarded', () => {
    render(<Input disabled aria-label="x" />);
    expect(screen.getByLabelText('x')).toBeDisabled();
  });
});
