import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

vi.mock('@/ws/WebSocketProvider', () => ({
  useWsContext: vi.fn(() => ({
    send: mockSend,
    subscribe: mockSubscribe,
    state: 'connected' as const,
  })),
}));

let mockIsMockMode = false;
vi.mock('@/shared/lib/env', () => ({
  get IS_MOCK_MODE() {
    return mockIsMockMode;
  },
}));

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
import { useChessWebSocket } from './useChessWebSocket';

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
  beforeEach(() => {
    vi.clearAllMocks();
    mockSubscribeCallback = null;
    mockIsMockMode = false;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('mock mode: returns no-op stubs, isWsReady=false', () => {
    mockIsMockMode = true;
    const opts = defaultOptions();
    const { result } = renderHook(() => useChessWebSocket(opts));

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
    renderHook(() => useChessWebSocket(opts));

    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(typeof mockSubscribeCallback).toBe('function');
  });

  it('chess:move_made -> calls onMoveMade with correct args', () => {
    const opts = defaultOptions();
    renderHook(() => useChessWebSocket(opts));

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — callback set by mockSubscribe in beforeEach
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
    renderHook(() => useChessWebSocket(opts));

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — callback set by mockSubscribe in beforeEach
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
    renderHook(() => useChessWebSocket(opts));

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — callback set by mockSubscribe in beforeEach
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
    renderHook(() => useChessWebSocket(opts));

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — callback set by mockSubscribe in beforeEach
      mockSubscribeCallback!({
        type: 'chess:draw_offered',
        payload: { duelId: DUEL_ID, by: OPPONENT },
      });
    });

    expect(opts.onDrawOffered).toHaveBeenCalledWith(OPPONENT);
  });

  it('error ILLEGAL_MOVE -> calls onIllegalMoveRejected', () => {
    const opts = defaultOptions();
    renderHook(() => useChessWebSocket(opts));

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — callback set by mockSubscribe in beforeEach
      mockSubscribeCallback!({
        type: 'error',
        payload: { code: 'ILLEGAL_MOVE', message: 'Invalid move' },
      });
    });

    expect(opts.onIllegalMoveRejected).toHaveBeenCalledTimes(1);
  });

  it('sendMove/sendResign/sendDrawOffer/sendDrawAccept send correct messages', () => {
    const opts = defaultOptions();
    const { result } = renderHook(() => useChessWebSocket(opts));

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
    renderHook(() => useChessWebSocket(opts));

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — callback set by mockSubscribe in beforeEach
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
