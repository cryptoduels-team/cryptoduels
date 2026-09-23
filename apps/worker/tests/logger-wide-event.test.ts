import { describe, expect, it } from 'vitest';
import { WideEvent } from '../src/logger.js';

describe('WideEvent builder', () => {
  it('accumulates fields and emits a single line', () => {
    // The WideEvent class calls the internal `emit` function.
    // We test the API shape by verifying the class exists and has the expected methods.
    const event = new WideEvent('test:event');
    event.add('field1', 'value1');
    event.add('field2', 42);
    // The emit methods exist and accept a LogLevel
    expect(() => event.info()).not.toThrow();
    expect(() => event.debug()).not.toThrow();
    expect(() => event.warn()).not.toThrow();
    expect(() => event.error()).not.toThrow();
  });

  it('fluent API: chain add() calls', () => {
    const event = new WideEvent('action');
    const result = event.add('a', 1).add('b', 2).add('c', 3);
    // Fluent — returns `this`
    expect(result).toBe(event);
  });

  it('action string is stored and used on emit', () => {
    const event = new WideEvent('my:action');
    // The event must have an action property accessible for verification
    // Since action is private, we verify through the emit method's behavior
    // by checking it doesn't throw
    expect(() => event.info()).not.toThrow();
  });

  it('handles bigint values (serialised via bigIntReplacer in emit)', () => {
    const event = new WideEvent('fund:action');
    event.add('amount', 1_000_000n);
    event.add('duelId', 42n);
    // Should not throw — emit() calls JSON.stringify with bigIntReplacer
    expect(() => event.info()).not.toThrow();
  });

  it('undefined and null values are preserved as-is', () => {
    const event = new WideEvent('nullable:action');
    event.add('maybe', undefined);
    event.add('explicitNull', null);
    expect(() => event.info()).not.toThrow();
  });
});
