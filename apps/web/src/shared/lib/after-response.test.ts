import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

vi.mock('next/server', () => ({
  after: vi.fn(),
}));

import { after } from 'next/server';
import { scheduleAfterResponse } from './after-response';

const mockAfter = vi.mocked(after);

describe('scheduleAfterResponse', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls after() with the provided callback', () => {
    const callback = vi.fn().mockResolvedValue(undefined);

    scheduleAfterResponse(callback);

    expect(mockAfter).toHaveBeenCalledTimes(1);
    expect(mockAfter).toHaveBeenCalledWith(expect.any(Function));
  });

  it('passes an async callback to after()', () => {
    const callback = vi.fn().mockResolvedValue(undefined);

    scheduleAfterResponse(callback);

    expect(mockAfter).toHaveBeenCalledWith(expect.any(Function));
  });

  it('wraps callback to swallow errors (after() logs but does not throw)', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const callback = vi.fn().mockRejectedValue(new Error('log failed'));

    scheduleAfterResponse(callback);

    expect(mockAfter).toHaveBeenCalledTimes(1);
    const wrappedCallback = mockAfter.mock.calls[0][0] as () => Promise<void>;

    // Should not throw — errors are swallowed like real after() behavior
    await expect(wrappedCallback()).resolves.not.toThrow();
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('after() callback failed'),
      expect.any(Error),
    );

    consoleError.mockRestore();
  });

  it('handles synchronous callbacks', async () => {
    const callback = vi.fn();

    scheduleAfterResponse(callback);

    const wrappedCallback = mockAfter.mock.calls[0][0] as () => void;
    await expect(wrappedCallback()).resolves.not.toThrow();
  });

  it('handles successful async callbacks without logging errors', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const callback = vi.fn().mockResolvedValue('ok');

    scheduleAfterResponse(callback);

    const wrappedCallback = mockAfter.mock.calls[0][0] as () => Promise<void>;
    await wrappedCallback();

    expect(consoleError).not.toHaveBeenCalled();

    consoleError.mockRestore();
  });
});
