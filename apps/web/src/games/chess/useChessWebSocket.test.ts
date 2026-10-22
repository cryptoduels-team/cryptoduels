import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { importWithMockMode, resetMockMode } from '@/test/mock-mode';
import { loadWsWrapper } from '@/test/ws-context';
import type { WsContextValue } from '@/ws/WebSocketProvider';

// The suite used to fake useWsContext; it now provides the real context. It is
// rebuilt in beforeEach because importWithMockMode resets the module registry.
let WsWrapper: Awaited<ReturnType<typeof loadWsWrapper>>;

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockSend = vi.fn();
let mockSubscribeCallback: ((msg: unknown) => void) | null = null;
const mockSubscribe = vi.fn((cb: (msg: unknown) => void) => {
  mockSubscribeCallback = cb;
  return () => {
    mockSubscribeCallback = null;
  };
});

vi.mock('@/games/chess/resolver', () => ({
  mapChessResult: vi.fn((winner: string | null, loser: string, reason: string) => ({
    winnerId: winner ?? '',
    loserId: loser,
    winnerDisplay: reason,
    loserDisplay: reason,
    isTie: winner === null,
  })),
}));

import { mapChessResult } from '@/games/chess/resolver';
import type { useChessWebSocket } from './useChessWebSocket';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DUEL_ID = 'duel-chess-001';
const PLAYER = '0xPlayer1111111111111111111111111111111111' as `0x${string}`;
const OPPONENT = '0xOpponent2222222222222222222222222222222222' as `0x${string}`;

function defaultOptions(overrides: Record<string, unknown> = {}) {
  return {
    duelId: DUEL_ID,
    playerAddress: PLAYER,
    opponentAddress: OPPONENT,
    gameOver: false,
    onMoveMade: vi.fn(),
    onGameOver: vi.fn(),
    onDrawOffered: vi.fn(),
    onIllegalMoveRejected: vi.fn(),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useChessWebSocket', () => {
  // The production hook for the current test. IS_MOCK_MODE is a module-level
  // constant, so the suite runs with mock mode off and reloads the module; the
  // mock-mode test below loads its own copy with the env flipped.
  let useLiveHook: typeof useChessWebSocket;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockSubscribeCallback = null;
    ({ useChessWebSocket: useLiveHook } = await importWithMockMode<{
      useChessWebSocket: typeof useChessWebSocket;
    }>('@/games/chess/useChessWebSocket', false));
    // importWithMockMode reset the registry, so the provider has to come from the
    // same graph the hook will import.
    WsWrapper = await loadWsWrapper(
      () =>
        ({
          send: mockSend,
          subscribe: mockSubscribe,
          state: 'connected',
        }) as Partial<WsContextValue>,
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
    resetMockMode();
  });

  it('mock mode: returns no-op stubs, isWsReady=false', async () => {
    const opts = defaultOptions();
    const { useChessWebSocket: useMockModeHook } = await importWithMockMode<{
      useChessWebSocket: typeof useChessWebSocket;
    }>('@/games/chess/useChessWebSocket', true);
    // This test reloads the module, which invalidates the wrapper from beforeEach.
    const MockWrapper = await loadWsWrapper(
      () =>
        ({
          send: mockSend,
          subscribe: mockSubscribe,
          state: 'connected',
        }) as Partial<WsContextValue>,
    );
    const { result } = renderHook(() => useMockModeHook(opts), { wrapper: MockWrapper });

    expect(result.current.isWsReady).toBe(false);
    // Stubs should not throw
    result.current.sendMove('e2e4', 'fen');
    result.current.sendResign();
    result.current.sendDrawOffer();
    result.current.sendDrawAccept();

    // send should NOT have been called (stubs are no-ops)
    expect(mockSend).not.toHaveBeenCalled();
    // subscribe should NOT have been called in mock mode (useEffect returns early)
    expect(mockSubscribe).not.toHaveBeenCalled();
  });

  it('production: subscribes to messages on mount', () => {
    const opts = defaultOptions();
    renderHook(() => useLiveHook(opts), { wrapper: WsWrapper });

    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(typeof mockSubscribeCallback).toBe('function');
  });

  it('chess:move_made -> calls onMoveMade with correct args', () => {
    const opts = defaultOptions();
    renderHook(() => useLiveHook(opts), { wrapper: WsWrapper });

    act(() => {
      mockSubscribeCallback!({
        type: 'chess:move_made',
        payload: {
          duelId: DUEL_ID,
          move: 'e2e4',
          fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR',
          whiteTimeMs: 290000,
          blackTimeMs: 300000,
        },
      });
    });

    expect(opts.onMoveMade).toHaveBeenCalledWith(
      'e2e4',
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR',
      290000,
      300000,
    );
  });

  it('chess:move_made with wrong duelId -> ignored', () => {
    const opts = defaultOptions();
    renderHook(() => useLiveHook(opts), { wrapper: WsWrapper });

    act(() => {
      mockSubscribeCallback!({
        type: 'chess:move_made',
        payload: {
          duelId: 'wrong-duel-id',
          move: 'e2e4',
          fen: 'some-fen',
          whiteTimeMs: 290000,
          blackTimeMs: 300000,
        },
      });
    });

    expect(opts.onMoveMade).not.toHaveBeenCalled();
  });

  it('chess:game_over -> calls onGameOver with mapped result', () => {
    const opts = defaultOptions();
    renderHook(() => useLiveHook(opts), { wrapper: WsWrapper });

    act(() => {
      mockSubscribeCallback!({
        type: 'chess:game_over',
        correlationId: 'cid-go',
        payload: {
          duelId: DUEL_ID,
          winner: PLAYER,
          reason: 'checkmate',
          replayHash: 'hash123',
        },
      });
    });

    expect(mapChessResult).toHaveBeenCalledWith(PLAYER, OPPONENT, 'checkmate');
    expect(opts.onGameOver).toHaveBeenCalledWith(
      expect.objectContaining({ winnerId: PLAYER }),
      'checkmate',
    );
  });

  it('chess:draw_offered -> calls onDrawOffered', () => {
    const opts = defaultOptions();
    renderHook(() => useLiveHook(opts), { wrapper: WsWrapper });

    act(() => {
      mockSubscribeCallback!({
        type: 'chess:draw_offered',
        payload: { duelId: DUEL_ID, by: OPPONENT },
      });
    });

    expect(opts.onDrawOffered).toHaveBeenCalledWith(OPPONENT);
  });

  it('error ILLEGAL_MOVE -> calls onIllegalMoveRejected', () => {
    const opts = defaultOptions();
    renderHook(() => useLiveHook(opts), { wrapper: WsWrapper });

    act(() => {
      mockSubscribeCallback!({
        type: 'error',
        payload: { code: WsErrorCode.CHOICE_INVALID, message: 'Invalid move' },
      });
    });

    expect(opts.onIllegalMoveRejected).toHaveBeenCalledTimes(1);
  });

  it('sendMove/sendResign/sendDrawOffer/sendDrawAccept send correct messages', () => {
    const opts = defaultOptions();
    const { result } = renderHook(() => useLiveHook(opts), { wrapper: WsWrapper });

    result.current.sendMove('d2d4', 'fen-after-d4');
    expect(mockSend).toHaveBeenCalledWith({
      type: 'chess:move',
      payload: { duelId: DUEL_ID, move: 'd2d4', fen: 'fen-after-d4' },
    });

    result.current.sendResign();
    expect(mockSend).toHaveBeenCalledWith({
      type: 'chess:resign',
      payload: { duelId: DUEL_ID },
    });

    result.current.sendDrawOffer();
    expect(mockSend).toHaveBeenCalledWith({
      type: 'chess:draw_offer',
      payload: { duelId: DUEL_ID },
    });

    result.current.sendDrawAccept();
    expect(mockSend).toHaveBeenCalledWith({
      type: 'chess:draw_accept',
      payload: { duelId: DUEL_ID },
    });
  });

  it('ignores messages when gameOver=true', () => {
    const opts = defaultOptions({ gameOver: true });
    renderHook(() => useLiveHook(opts), { wrapper: WsWrapper });

    act(() => {
      mockSubscribeCallback!({
        type: 'chess:move_made',
        payload: {
          duelId: DUEL_ID,
          move: 'e2e4',
          fen: 'some-fen',
          whiteTimeMs: 290000,
          blackTimeMs: 300000,
        },
      });
    });

    expect(opts.onMoveMade).not.toHaveBeenCalled();
  });
});
