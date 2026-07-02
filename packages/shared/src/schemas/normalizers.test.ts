import { describe, it, expect } from 'vitest';
import { CompactString } from './normalizers.js';

describe('CompactString (custom .overwrite normalization)', () => {
  it('removes all whitespace from a string', () => {
    const result = CompactString.parse('hello  world   foo');
    expect(result).toBe('helloworldfoo');
  });

  it('preserves type as string', () => {
    const data: string = CompactString.parse('  test  ');
    expect(data).toBe('test');
  });

  it('handles empty string', () => {
    expect(CompactString.parse('')).toBe('');
  });
});
