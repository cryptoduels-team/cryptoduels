import type { AfterTask } from 'next/dist/server/after';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/server', () => ({
  after: vi.fn((task: AfterTask<unknown>) => {
    if (typeof task === 'function') task();
  }),
}));

import { after } from 'next/server';
import { scheduleAfterResponse } from './schedule-after-response';

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(after).mockImplementation((task: AfterTask<unknown>) => {
    if (typeof task === 'function') {
      task();
    }
  });
});

describe('scheduleAfterResponse', () => {
  it('schedules a callback to run after response', () => {
    const callback = vi.fn();
    scheduleAfterResponse(callback);
    expect(after).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('passes an async callback', () => {
    const callback = vi.fn(async () => {
      await Promise.resolve();
    });
    scheduleAfterResponse(callback);
    expect(after).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('catches errors in the callback without crashing', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const callback = vi.fn(() => {
      throw new Error('Logging failed');
    });
    expect(() => scheduleAfterResponse(callback)).not.toThrow();
    errorSpy.mockRestore();
  });

  it('logs structured error when callback throws', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const callback = vi.fn(() => {
      throw new Error('Analytics error');
    });
    scheduleAfterResponse(callback);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logArg = errorSpy.mock.calls[0][0];
    expect(logArg).toContain('scheduleAfterResponse');
    errorSpy.mockRestore();
  });

  it('supports callbacks that return a promise', () => {
    const callback = vi.fn(async () => {
      await Promise.resolve();
    });
    scheduleAfterResponse(callback);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('accepts label for error logging context', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const callback = vi.fn(() => {
      throw new Error('Failed');
    });
    scheduleAfterResponse(callback, 'logDeposit');
    const logArg = errorSpy.mock.calls[0][0];
    expect(logArg).toContain('logDeposit');
    errorSpy.mockRestore();
  });
});
