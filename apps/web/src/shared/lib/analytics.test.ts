import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { track: mockTrack } = vi.hoisted(() => ({ track: vi.fn() }));

vi.mock('@vercel/analytics', () => {
  return { track: mockTrack };
});

import { trackEvent } from './analytics';

const originalWindow = global.window;

beforeEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
  // Restore jsdom's window
  if (originalWindow && typeof global.window === 'undefined') {
    (global as { window: typeof originalWindow }).window = originalWindow;
  }
});

afterEach(() => {
  if (originalWindow && typeof global.window === 'undefined') {
    (global as { window: typeof originalWindow }).window = originalWindow;
  }
});

describe('trackEvent', () => {
  it('calls va.track with event and properties', () => {
    trackEvent('duel_created', { duelId: '42', gameType: 'coin_flip' });

    expect(mockTrack).toHaveBeenCalledWith('duel_created', {
      duelId: '42',
      gameType: 'coin_flip',
    });
  });

  it('calls va.track with event when properties are undefined', () => {
    trackEvent('deposit_confirmed');

    expect(mockTrack).toHaveBeenCalledWith('deposit_confirmed', undefined);
  });

  it('ignores unknown event names', () => {
    trackEvent('unknown_event_name' as never);

    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('does not call va.track when window is undefined (SSR)', async () => {
    delete (global as { window?: unknown }).window;

    vi.resetModules();
    const { trackEvent: trackEventSSR } = await import('./analytics');

    trackEventSSR('deposit_confirmed');

    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('never throws when the provider throws (a beacon must not break the caller)', () => {
    // The call sites sit inside the deposit/withdraw try/catch, whose failure UI
    // is about the real operation: a thrown beacon would tell a player their
    // successful deposit failed.
    mockTrack.mockImplementationOnce(() => {
      throw new Error('beacon exploded');
    });

    expect(() => trackEvent('deposit_confirmed', { amount: 5 })).not.toThrow();
  });
});
