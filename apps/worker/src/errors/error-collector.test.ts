import { describe, expect, it } from 'vitest';
import { ErrorCollector } from './error-collector.js';

describe('ErrorCollector', () => {
  it('starts empty', () => {
    const collector = new ErrorCollector();
    expect(collector.hasErrors()).toBe(false);
    expect(collector.getErrors()).toHaveLength(0);
  });

  it('add() stores errors and hasErrors() returns true', () => {
    const collector = new ErrorCollector();
    collector.add(new Error('first'));
    expect(collector.hasErrors()).toBe(true);
    expect(collector.getErrors()).toHaveLength(1);
  });

  it('getErrors() returns a copy, not the internal array', () => {
    const collector = new ErrorCollector();
    collector.add(new Error('x'));
    const copy = collector.getErrors();
    copy.push(new Error('y'));
    expect(collector.getErrors()).toHaveLength(1);
  });

  it('throw() with single error rethrows that exact error', () => {
    const collector = new ErrorCollector();
    const original = new Error('single');
    collector.add(original);

    expect(() => collector.throw()).toThrow(original);
  });

  it('throw() with multiple errors throws AggregateError', () => {
    const collector = new ErrorCollector();
    const e1 = new Error('first');
    const e2 = new Error('second');
    collector.add(e1);
    collector.add(e2);

    try {
      collector.throw();
      expect.fail('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(AggregateError);
      const agg = err as AggregateError;
      expect(agg.errors).toHaveLength(2);
      expect(agg.errors[0]).toBe(e1);
      expect(agg.errors[1]).toBe(e2);
      expect(agg.message).toBe('2 errors occurred');
    }
  });

  it('throw() when empty throws nothing (no-op)', () => {
    const collector = new ErrorCollector();
    // Should not throw
    collector.throw();
  });

  it('collects multiple errors from validation loop', () => {
    const collector = new ErrorCollector();
    const fields = [
      { name: 'email', valid: false, msg: 'Email required' },
      { name: 'name', valid: false, msg: 'Name too short' },
      { name: 'age', valid: true, msg: '' },
    ];

    for (const f of fields) {
      if (!f.valid) collector.add(new Error(f.msg));
    }

    expect(collector.hasErrors()).toBe(true);
    expect(collector.getErrors()).toHaveLength(2);
  });
});
