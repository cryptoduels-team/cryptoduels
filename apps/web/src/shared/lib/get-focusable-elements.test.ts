import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  getFocusableElements,
  isFocusable,
  FOCUSABLE_SELECTOR,
} from './get-focusable-elements';

describe('FOCUSABLE_SELECTOR', () => {
  it('is a non-empty string', () => {
    expect(FOCUSABLE_SELECTOR).toBeTypeOf('string');
    expect(FOCUSABLE_SELECTOR.length).toBeGreaterThan(0);
  });

  it('includes inert exclusion', () => {
    expect(FOCUSABLE_SELECTOR).toContain('inert');
  });
});

describe('isFocusable', () => {
  it('returns true for a matching element', () => {
    const btn = document.createElement('button');
    expect(isFocusable(btn)).toBe(true);
  });

  it('returns false for hidden elements', () => {
    const btn = document.createElement('button');
    btn.style.display = 'none';
    expect(isFocusable(btn)).toBe(false);
  });

  it('returns false for invisible elements', () => {
    const btn = document.createElement('button');
    btn.style.visibility = 'hidden';
    expect(isFocusable(btn)).toBe(false);
  });

  it('returns false for inert elements', () => {
    const btn = document.createElement('button');
    btn.setAttribute('inert', '');
    expect(isFocusable(btn)).toBe(false);
  });
});

describe('getFocusableElements', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('returns empty array for container with no focusable elements', () => {
    container.innerHTML = '<p>Texto</p>';
    const result = getFocusableElements(container);
    expect(result).toEqual([]);
  });

  it('finds anchor tags with href', () => {
    container.innerHTML = '<a href="/test">Link</a>';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].tagName).toBe('A');
  });

  it('finds button elements', () => {
    container.innerHTML = '<button>Click</button>';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].tagName).toBe('BUTTON');
  });

  it('finds input elements', () => {
    container.innerHTML = '<input type="text" />';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].tagName).toBe('INPUT');
  });

  it('finds textarea elements', () => {
    container.innerHTML = '<textarea></textarea>';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].tagName).toBe('TEXTAREA');
  });

  it('finds select elements', () => {
    container.innerHTML = '<select><option>A</option></select>';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].tagName).toBe('SELECT');
  });

  it('finds elements with tabindex >= 0', () => {
    container.innerHTML = '<div tabindex="0">Focusable</div>';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
  });

  it('excludes elements with tabindex="-1"', () => {
    container.innerHTML = '<div tabindex="-1">Not focusable</div>';
    const result = getFocusableElements(container);
    expect(result).toEqual([]);
  });

  it('excludes disabled buttons', () => {
    container.innerHTML =
      '<button disabled>Disabled</button><button>Active</button>';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].textContent).toBe('Active');
  });

  it('excludes hidden inputs', () => {
    container.innerHTML =
      '<input type="hidden" /><input type="text" />';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].getAttribute('type')).toBe('text');
  });

  it('finds contenteditable elements', () => {
    container.innerHTML =
      '<div contenteditable="true">Editable</div>';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
  });

  it('returns elements in DOM order', () => {
    container.innerHTML = `
      <button>First</button>
      <a href="/x">Second</a>
      <input type="text" />
    `;
    const result = getFocusableElements(container);
    expect(result).toHaveLength(3);
    expect(result[0].textContent).toBe('First');
    expect(result[1].textContent).toBe('Second');
    expect(result[2].tagName).toBe('INPUT');
  });

  it('excludes elements with inert attribute', () => {
    container.innerHTML =
      '<button inert>Not focusable</button><button>Focusable</button>';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].textContent).toBe('Focusable');
  });

  it('excludes elements with aria-disabled="true"', () => {
    container.innerHTML =
      '<button aria-disabled="true">Not focusable</button><button>Focusable</button>';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].textContent).toBe('Focusable');
  });

  it('finds audio elements with controls', () => {
    container.innerHTML = '<audio controls></audio>';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].tagName).toBe('AUDIO');
  });

  it('excludes audio elements without controls', () => {
    container.innerHTML = '<audio></audio>';
    const result = getFocusableElements(container);
    expect(result).toEqual([]);
  });

  it('excludes hidden elements by default (visibleOnly: true)', () => {
    container.innerHTML =
      '<button>Visible</button><button style="display:none">Hidden</button>';
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].textContent).toBe('Visible');
  });

  it('includes hidden elements when visibleOnly is false', () => {
    container.innerHTML =
      '<button>Visible</button><button style="display:none">Hidden</button>';
    const result = getFocusableElements(container, { visibleOnly: false });
    expect(result).toHaveLength(2);
  });

  it('sorts by tabindex when sortByTabindex is true', () => {
    container.innerHTML = `
      <button tabindex="2">High</button>
      <button tabindex="0">Default</button>
      <button tabindex="-1">Not focusable</button>
    `;
    const result = getFocusableElements(container, { sortByTabindex: true });
    expect(result).toHaveLength(2);
    expect(result[0].textContent).toBe('Default');
    expect(result[1].textContent).toBe('High');
  });

  it('finds elements in shadow DOM', () => {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<button>Shadow button</button>';
    container.appendChild(host);
    const result = getFocusableElements(container);
    expect(result).toHaveLength(1);
    expect(result[0].textContent).toBe('Shadow button');
  });
});
