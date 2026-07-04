import { describe, it, expect } from 'vitest';
import { assertExhaustive } from './exhaustive.js';

describe('assertExhaustive', () => {
  it('throws an error with the default message', () => {
    expect(() => assertExhaustive(undefined as never)).toThrow(
      'Unexpected value',
    );
  });

  it('throws with a custom message', () => {
    expect(() => assertExhaustive('bad' as never, 'custom message')).toThrow(
      'custom message',
    );
  });

  it('is usable in a switch default case', () => {
    type Color = 'red' | 'green' | 'blue';
    function describe(c: Color): string {
      switch (c) {
        case 'red':
          return 'fire';
        case 'green':
          return 'grass';
        case 'blue':
          return 'water';
        default:
          return assertExhaustive(c);
      }
    }
    expect(describe('red')).toBe('fire');
  });
});
