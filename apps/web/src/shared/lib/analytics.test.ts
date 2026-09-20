import { beforeEach, describe, expect, it, vi } from 'vitest';

const { track: mockTrack } = vi.hoisted(() => ({ track: vi.fn() }));

vi.mock('@vercel/analytics', () => {
  return { track: mockTrack };
});

import { trackEvent } from './analytics';

beforeEach(() => {
  vi.clearAllMocks();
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
});
