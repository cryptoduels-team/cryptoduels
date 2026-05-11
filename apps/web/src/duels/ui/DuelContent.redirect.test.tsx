/**
 * Regression test for fix/duel-content-redirect-in-render.
 *
 * PR-9 (commit c557afd6) promoted the `replace('/lobby')` from a useMountEffect
 * into the render body. That makes router.replace fire on every render — under
 * React 19 strict-mode dev the component renders twice → duplicate navigations;
 * in concurrent renders the render can be discarded and re-attempted → history
 * races.
 *
 * This spec re-renders the component under invalid params and asserts that
 * replace() is called exactly once. With the bug present, a re-render produces
 * a second call.
 */

import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const replaceMock = vi.fn();
const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
  useSearchParams: () => ({ get: () => null }), // invalid params → null
}));

vi.mock('@/shared/lib/env', () => ({
  IS_MOCK_MODE: true,
  assertMockMode: () => undefined,
}));

vi.mock('@/wallet/context/WalletContext', () => ({
  useWallet: () => ({ address: undefined, balance: '0.00' }),
}));

vi.mock('@/shared/hooks/useWakeLock', () => ({
  useWakeLock: () => undefined,
}));

vi.mock('@/games/registry', () => ({
  getGame: () => undefined,
  getGameIcon: () => () => null,
}));

vi.mock('@/matchmaking/data/matchmaking-data', () => ({
  getTierById: () => undefined,
  MOCK_TIERS: [],
}));

import { DuelContent } from '@/duels/ui/DuelContent';

describe('DuelContent — redirect on invalid params', () => {
  afterEach(() => {
    replaceMock.mockClear();
    pushMock.mockClear();
  });

  it('invokes router.replace exactly once on mount when params are invalid', () => {
    render(<DuelContent />);
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith('/lobby');
  });

  it('does not duplicate router.replace across re-renders (no render-time side effects)', () => {
    const { rerender } = render(<DuelContent />);
    expect(replaceMock).toHaveBeenCalledTimes(1);

    rerender(<DuelContent />);
    rerender(<DuelContent />);

    expect(replaceMock).toHaveBeenCalledTimes(1);
  });
});
