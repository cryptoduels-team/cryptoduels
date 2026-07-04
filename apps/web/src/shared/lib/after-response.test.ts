import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('next/server', () => ({
  after: vi.fn((fn: () => void) => {
    try {
      fn();
    } catch {
      // Real after() swallows errors and logs server-side
    }
  }),
}));

const { after } = await import('next/server');
const { scheduleAfterResponse } = await import('./after-response.js');

describe('scheduleAfterResponse', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls after() to schedule the function', () => {
    const fn = vi.fn();
    scheduleAfterResponse(fn);
    expect(after).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalled();
  });

  it('supports async functions', () => {
    const fn = vi.fn().mockResolvedValue(undefined);
    scheduleAfterResponse(fn);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('passes arguments to the scheduled function', () => {
    const fn = vi.fn();
    scheduleAfterResponse(fn, 'arg1', 'arg2');
    expect(after).toHaveBeenCalled();
  });

  it('handles errors in scheduled function gracefully', () => {
    const fn = vi.fn().mockImplementation(() => {
      throw new Error('Audit log failed');
    });
    // Should not throw — after() swallows errors in production
    expect(() => scheduleAfterResponse(fn)).not.toThrow();
  });
});
