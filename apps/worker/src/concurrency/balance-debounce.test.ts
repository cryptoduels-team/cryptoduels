import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BalanceDebouncer } from './balance-debounce.js';

describe('BalanceDebouncer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces rapid calls into single refresh', async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const debouncer = new BalanceDebouncer(refresh, 300);

    debouncer.schedule('0xabc');
    debouncer.schedule('0xabc');
    debouncer.schedule('0xabc');

    expect(refresh).not.toHaveBeenCalled();

    vi.advanceTimersByTime(300);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith('0xabc');
  });

  it('cancel stops pending refresh', () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const debouncer = new BalanceDebouncer(refresh, 300);

    debouncer.schedule('0xabc');
    debouncer.cancel('0xabc');

    vi.advanceTimersByTime(300);

    expect(refresh).not.toHaveBeenCalled();
  });

  it('cancelAll clears all pending refreshes', () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const debouncer = new BalanceDebouncer(refresh, 300);

    debouncer.schedule('0xabc');
    debouncer.schedule('0xdef');
    debouncer.cancelAll();

    vi.advanceTimersByTime(300);

    expect(refresh).not.toHaveBeenCalled();
  });
});
