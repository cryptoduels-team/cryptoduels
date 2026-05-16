/**
 * useBotOfferHandler — accept / decline wrappers for queue:bot_offered.
 *
 * Verifies idempotency (double-click safe) and that the correct wire messages
 * are dispatched. The hook does NOT manage state — the reducer + WS provider
 * own that. It only translates user intent into outbound WS messages.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBotOfferHandler } from './useBotOfferHandler';

describe('useBotOfferHandler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('acceptBotOffer sends queue:bot_accepted', () => {
    const send = vi.fn();
    const { result } = renderHook(() => useBotOfferHandler(send));

    act(() => {
      result.current.acceptBotOffer();
    });

    expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'queue:bot_accepted' });
  });

  it('declineBotOffer sends queue:leave', () => {
    const send = vi.fn();
    const { result } = renderHook(() => useBotOfferHandler(send));

    act(() => {
      result.current.declineBotOffer();
    });

    expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'queue:leave' });
  });

  it('acceptBotOffer is idempotent on double-click within the same offer', () => {
    const send = vi.fn();
    const { result } = renderHook(() => useBotOfferHandler(send));

    act(() => {
      result.current.acceptBotOffer();
      result.current.acceptBotOffer();
      result.current.acceptBotOffer();
    });

    expect(send).toHaveBeenCalledTimes(1);
  });

  it('declineBotOffer is idempotent on double-click within the same offer', () => {
    const send = vi.fn();
    const { result } = renderHook(() => useBotOfferHandler(send));

    act(() => {
      result.current.declineBotOffer();
      result.current.declineBotOffer();
    });

    expect(send).toHaveBeenCalledTimes(1);
  });

  it('once accepted, a subsequent decline does not fire either', () => {
    const send = vi.fn();
    const { result } = renderHook(() => useBotOfferHandler(send));

    act(() => {
      result.current.acceptBotOffer();
      result.current.declineBotOffer();
    });

    expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'queue:bot_accepted' });
  });

  it('reset() clears the submitted flag so a new offer can be acted on', () => {
    const send = vi.fn();
    const { result } = renderHook(() => useBotOfferHandler(send));

    act(() => {
      result.current.acceptBotOffer();
    });
    expect(send).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.reset();
    });

    act(() => {
      result.current.declineBotOffer();
    });

    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith({ type: 'queue:leave' });
  });
});
