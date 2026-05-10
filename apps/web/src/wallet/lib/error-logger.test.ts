import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDisabledQueryWarning, useErrorLogger } from '@/wallet/lib/error-logger';

describe('useErrorLogger', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('does not log when error is null/undefined', () => {
    renderHook(() => useErrorLogger(null, '[test]'));
    renderHook(() => useErrorLogger(undefined, '[test]'));
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('logs once with prefix and error.message when error is present', () => {
    const error = new Error('rpc failed');
    renderHook(() => useErrorLogger(error, '[useUsdcBalance]'));
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith('[useUsdcBalance]', 'rpc failed');
  });

  it('does not re-log on re-render with the same error reference', () => {
    const error = new Error('rpc failed');
    const { rerender } = renderHook(({ err }) => useErrorLogger(err, '[test]'), {
      initialProps: { err: error as Error | null },
    });
    rerender({ err: error });
    rerender({ err: error });
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  });

  it('re-logs when the error reference changes', () => {
    const errorA = new Error('a');
    const errorB = new Error('b');
    const { rerender } = renderHook(({ err }) => useErrorLogger(err, '[test]'), {
      initialProps: { err: errorA as Error | null },
    });
    rerender({ err: errorB });
    expect(consoleErrorSpy).toHaveBeenCalledTimes(2);
    expect(consoleErrorSpy).toHaveBeenNthCalledWith(2, '[test]', 'b');
  });

  it('logs error.toString() fallback when message is empty', () => {
    const error = new Error('');
    renderHook(() => useErrorLogger(error, '[test]'));
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  });
});

describe('useDisabledQueryWarning', () => {
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
  });

  it('does not warn when condition is false', () => {
    renderHook(() => useDisabledQueryWarning(false, '[test]', 'something'));
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it('warns once with prefix + message when condition is true', () => {
    renderHook(() =>
      useDisabledQueryWarning(true, '[useUsdcBalance]', 'USDC_ADDRESS is empty'),
    );
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      '[useUsdcBalance] Query DISABLED:',
      'USDC_ADDRESS is empty',
    );
  });

  it('does not re-warn on re-render with same true condition', () => {
    const { rerender } = renderHook(
      ({ cond }) => useDisabledQueryWarning(cond, '[test]', 'reason'),
      { initialProps: { cond: true } },
    );
    rerender({ cond: true });
    rerender({ cond: true });
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
  });

  it('re-warns when condition flips false → true', () => {
    const { rerender } = renderHook(
      ({ cond }) => useDisabledQueryWarning(cond, '[test]', 'reason'),
      { initialProps: { cond: false } },
    );
    rerender({ cond: true });
    rerender({ cond: false });
    rerender({ cond: true });
    expect(consoleWarnSpy).toHaveBeenCalledTimes(2);
  });
});
