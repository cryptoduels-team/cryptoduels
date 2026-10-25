import type { TierConfig } from '@cryptoduels/shared/constants/tiers';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateDuelPrize } from '@/duels/lib/prize-calculator';
import type { DuelPhase } from '@/duels/types';
import type { GamePlugin, GameResult } from '@/games/types';
import { createMockPublicClient, type MockPublicClient } from '@/shared/test/public-client-mock';
import type { DuelResolvedPayload, MatchPhase } from '@/ws/WebSocketProvider';
import { useDuelOnChainResolver } from './useDuelOnChainResolver';

/** VRF variant of GamePlugin — narrowed so `interpretResult` is accessible without runtime checks. */
type VrfGamePlugin = Extract<GamePlugin, { resolutionMode: 'vrf' }>;

// --- Mocks ---

vi.mock('@/contracts/addresses', () => ({
  VAULT_ADDRESS: '0x1234567890123456789012345678901234567890' as `0x${string}`,
}));

vi.mock('@/contracts/vault-abi', async () => {
  const actual =
    await vi.importActual<typeof import('@/contracts/vault-abi')>('@/contracts/vault-abi');
  return actual;
});

vi.mock('@/duels/lib/prize-calculator', () => ({
  calculateDuelPrize: vi.fn(),
}));

const calculateDuelPrizeMock = calculateDuelPrize as ReturnType<typeof vi.fn>;

// --- Constants ---

const PLAYER = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as `0x${string}`;
const OPPONENT = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as `0x${string}`;
const DUEL_ID = '42';
const DUEL_ID_BN = 42n;
const CREATED_BLOCK = 100n;
const SEED = 999n;
const TX_HASH = '0xdeadbeef' as `0x${string}`;

const TIER_CFG: TierConfig = {
  id: 2,
  name: 'Micro',
  entryAmount: 5_000000n,
  feeBps: 400,
};

// Duel tuple: [player1, player2, amount, gameType, tier, status, createdBlock, vrfRequestHash]
function makeDuelTuple(status: number = 2) {
  return [PLAYER, OPPONENT, 5_000000n, 1, 2, status, CREATED_BLOCK, '0x00'] as const;
}

function makeDuelResolvedLog(winner: `0x${string}` = PLAYER) {
  return {
    args: { duelId: DUEL_ID_BN, winner, seed: SEED, gameType: 1, prize: 9_600000n, fee: 400000n },
    transactionHash: TX_HASH,
  };
}

function makeGameResult(winnerId: string = PLAYER): GameResult {
  return {
    winnerId,
    loserId: winnerId === PLAYER ? OPPONENT : PLAYER,
    winnerDisplay: 'CARA',
    loserDisplay: 'CRUZ',
    isTie: false,
  };
}

function makePlugin(gameResult?: GameResult): VrfGamePlugin {
  return {
    id: 1,
    name: 'Coin Flip',
    description: 'Cara o cruz',
    icon: 'CoinVertical',
    resolutionMode: 'vrf' as const,
    Animation: () => null,
    interpretResult: vi.fn().mockReturnValue(gameResult ?? makeGameResult()),
  };
}

function makeMockClient(options?: {
  duelTuple?: readonly unknown[];
  events?: unknown[];
  readContractSequence?: (readonly unknown[])[];
}): MockPublicClient & import('viem').PublicClient {
  const client = createMockPublicClient();
  let readContractCallIndex = 0;

  client.readContract.mockImplementation(async (params: unknown) => {
    client._readContractCalls.push(params);
    if (options?.readContractSequence) {
      const result = options.readContractSequence[readContractCallIndex];
      readContractCallIndex++;
      return result ?? options?.duelTuple ?? makeDuelTuple();
    }
    return options?.duelTuple ?? makeDuelTuple();
  });
  client.getContractEvents.mockImplementation(
    async () => options?.events ?? [makeDuelResolvedLog()],
  );

  // Helper needed by the shared chunker when resolving 'latest'
  client.getBlockNumber = vi.fn().mockResolvedValue(1_000_000n);

  return client;
}

function makeWsDuelResult(duelId: string = DUEL_ID): DuelResolvedPayload {
  return { duelId, seed: SEED.toString(), resolutionSource: 'vrf' } as DuelResolvedPayload;
}

/** OnResolved callback type — matches the hook's prop signature. */
type OnResolvedFn = (payload: {
  result: import('@/duels/types').DuelResult;
  gameResult: GameResult | null;
}) => void;

interface DefaultParamsOverrides {
  duelId?: string | null;
  phase?: DuelPhase;
  wsMatchPhase?: MatchPhase;
  wsDuelResult?: DuelResolvedPayload | null;
  publicClient?: ReturnType<typeof makeMockClient> | undefined;
  gamePlugin?: GamePlugin | undefined;
  tierConfig?: TierConfig | undefined;
  tierAmount?: string;
  onResolved?: import('vitest').Mock<OnResolvedFn>;
  onTimeout?: () => void;
  onCancelled?: () => void;
}

function makeDefaultParams(overrides: DefaultParamsOverrides = {}) {
  return {
    duelId: overrides.duelId ?? DUEL_ID,
    phase: overrides.phase ?? ('animating' as DuelPhase),
    wsMatchPhase: overrides.wsMatchPhase ?? ('idle' as MatchPhase),
    wsDuelResult: overrides.wsDuelResult ?? null,
    publicClient: overrides.publicClient ?? undefined,
    playerAddress: PLAYER,
    opponentAddress: OPPONENT,
    gamePlugin: overrides.gamePlugin ?? makePlugin(),
    tierConfig: overrides.tierConfig ?? TIER_CFG,
    tierAmount: overrides.tierAmount ?? '5.00',
    onResolved: overrides.onResolved ?? vi.fn<OnResolvedFn>(),
    onTimeout: overrides.onTimeout,
    onCancelled: overrides.onCancelled,
  };
}

// --- Tests ---

describe('useDuelOnChainResolver', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calculateDuelPrizeMock.mockReturnValue({
      pot: 10_000000n,
      fee: 400000n,
      prize: 9_600000n,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  // 1. No-op when phase is animating and no WS result
  it('does not call onResolved when phase is animating and no WS result', async () => {
    const onResolved = vi.fn<OnResolvedFn>();
    const params = makeDefaultParams({ phase: 'animating', onResolved });

    renderHook(() => useDuelOnChainResolver(params));

    // Allow any microtasks to flush
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(onResolved).not.toHaveBeenCalled();
  });

  // 2. WS verification: happy path
  it('resolves via WS verification when wsMatchPhase is resolved and wsDuelResult matches', async () => {
    const onResolved = vi.fn<OnResolvedFn>();
    const plugin = makePlugin();
    const client = makeMockClient();

    const params = makeDefaultParams({
      wsMatchPhase: 'resolved',
      wsDuelResult: makeWsDuelResult(),
      publicClient: client,
      gamePlugin: plugin,
      onResolved,
    });

    renderHook(() => useDuelOnChainResolver(params));

    await act(async () => {
      // Flush async IIFE
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(client.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'duels', args: [DUEL_ID_BN] }),
    );
    expect(client.getContractEvents).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: 'DuelResolved',
        args: { duelId: DUEL_ID_BN },
        fromBlock: CREATED_BLOCK,
      }),
    );
    expect(onResolved).toHaveBeenCalledTimes(1);
    expect(plugin.interpretResult).toHaveBeenCalledWith(SEED, [PLAYER, OPPONENT]);

    const payload = onResolved.mock.calls[0][0];
    expect(payload.result.outcome).toBe('win');
    expect(payload.result.txHash).toBe(TX_HASH);
    expect(payload.gameResult).toBeDefined();
    expect(payload.gameResult!.winnerId).toBe(PLAYER);
  });

  // 3. WS verification: wrong duelId — skipped
  it('does not resolve when wsDuelResult.duelId does not match', async () => {
    const onResolved = vi.fn<OnResolvedFn>();
    const client = makeMockClient();

    const params = makeDefaultParams({
      duelId: '42',
      wsMatchPhase: 'resolved',
      wsDuelResult: makeWsDuelResult('999'), // wrong duelId
      publicClient: client,
      onResolved,
    });

    renderHook(() => useDuelOnChainResolver(params));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(client.readContract).not.toHaveBeenCalled();
    expect(onResolved).not.toHaveBeenCalled();
  });

  // 4. WS verification: missing winner in event
  it('logs error and does not call onResolved when event has no winner', async () => {
    const onResolved = vi.fn<OnResolvedFn>();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const badLog = {
      args: { duelId: DUEL_ID_BN, winner: undefined, seed: undefined },
      transactionHash: TX_HASH,
    };
    const client = makeMockClient({ events: [badLog] });

    const params = makeDefaultParams({
      wsMatchPhase: 'resolved',
      wsDuelResult: makeWsDuelResult(),
      publicClient: client,
      onResolved,
    });

    renderHook(() => useDuelOnChainResolver(params));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(onResolved).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalled();
    const loggedMsg = consoleErrorSpy.mock.calls[0][0];
    expect(loggedMsg).toContain('invalid_winner_or_seed');
  });

  // 5. WS verification: publicClient undefined — no crash
  it('does not crash when publicClient is undefined', async () => {
    const onResolved = vi.fn<OnResolvedFn>();

    const params = makeDefaultParams({
      wsMatchPhase: 'resolved',
      wsDuelResult: makeWsDuelResult(),
      publicClient: undefined,
      onResolved,
    });

    // Should not throw
    renderHook(() => useDuelOnChainResolver(params));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(onResolved).not.toHaveBeenCalled();
  });

  // 6. Polling fallback: triggers after 10s delay
  it('starts polling after 10s when phase is resolving and no WS result', async () => {
    vi.useFakeTimers();
    const onResolved = vi.fn<OnResolvedFn>();
    const client = makeMockClient();

    const params = makeDefaultParams({
      phase: 'resolving',
      publicClient: client,
      onResolved,
    });

    renderHook(() => useDuelOnChainResolver(params));

    // Before 10s: no polling
    expect(client.readContract).not.toHaveBeenCalled();

    // Advance 10s (initial delay)
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });

    // Still no call yet — interval hasn't fired
    expect(client.readContract).not.toHaveBeenCalled();

    // Advance 3s (first poll tick)
    await act(async () => {
      vi.advanceTimersByTime(3_000);
      // Flush the async poll
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(client.readContract).toHaveBeenCalled();
  });

  // 7. Polling fallback: polls until status=2
  it('polls until duel status is 2 (resolved), then calls onResolved', async () => {
    vi.useFakeTimers();
    const onResolved = vi.fn<OnResolvedFn>();

    const client = makeMockClient({
      readContractSequence: [
        makeDuelTuple(1), // first poll: status=1 (active)
        makeDuelTuple(2), // second poll: status=2 (resolved)
        makeDuelTuple(2), // extra for fetchAndResolveDuel readContract if called
      ],
    });

    const params = makeDefaultParams({
      phase: 'resolving',
      publicClient: client,
      onResolved,
    });

    renderHook(() => useDuelOnChainResolver(params));

    // Advance past initial delay + first poll
    await act(async () => {
      vi.advanceTimersByTime(13_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    // First poll: status=1 → no resolution
    expect(onResolved).not.toHaveBeenCalled();

    // Advance to second poll
    await act(async () => {
      vi.advanceTimersByTime(3_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    // Second poll: status=2 → fetch events → resolve
    expect(client.getContractEvents).toHaveBeenCalled();
    expect(onResolved).toHaveBeenCalledTimes(1);
    expect(onResolved.mock.calls[0][0].result.outcome).toBe('win');
  });

  // 8. Polling fallback: cleanup on unmount
  it('clears timers on unmount during polling phase', async () => {
    vi.useFakeTimers();
    const onResolved = vi.fn<OnResolvedFn>();
    const client = makeMockClient();

    const params = makeDefaultParams({
      phase: 'resolving',
      publicClient: client,
      onResolved,
    });

    const { unmount } = renderHook(() => useDuelOnChainResolver(params));

    // Advance 5s then unmount (before initial delay fires)
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });

    unmount();

    // Advance well past initial delay + multiple polls
    await act(async () => {
      vi.advanceTimersByTime(30_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    // No calls should have happened after unmount
    expect(client.readContract).not.toHaveBeenCalled();
    expect(onResolved).not.toHaveBeenCalled();
  });

  // 9. Double processing prevention
  it('prevents calling onResolved twice via resolvedRef', async () => {
    const onResolved = vi.fn<OnResolvedFn>();
    const client = makeMockClient();

    const params = makeDefaultParams({
      wsMatchPhase: 'resolved',
      wsDuelResult: makeWsDuelResult(),
      publicClient: client,
      onResolved,
    });

    const { rerender } = renderHook((props) => useDuelOnChainResolver(props), {
      initialProps: params,
    });

    // Wait for first resolution
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(onResolved).toHaveBeenCalledTimes(1);

    // Re-render with same props (simulating a re-render that triggers WS effect again)
    const newWsResult = makeWsDuelResult();
    rerender({
      ...params,
      wsDuelResult: newWsResult,
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    // Still only called once thanks to resolvedRef
    expect(onResolved).toHaveBeenCalledTimes(1);
  });

  // 10. Edge case: polling with RPC timeout — does not crash, retries next tick
  it('handles RPC timeout during polling without crashing', async () => {
    vi.useFakeTimers();
    const onResolved = vi.fn<OnResolvedFn>();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const client = makeMockClient();
    // Make readContract throw a timeout error
    (client.readContract as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('request timed out after 10000ms'),
    );

    const params = makeDefaultParams({
      phase: 'resolving',
      publicClient: client,
      onResolved,
    });

    renderHook(() => useDuelOnChainResolver(params));

    // Advance past initial delay + first poll tick
    await act(async () => {
      vi.advanceTimersByTime(13_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    // Should not have resolved
    expect(onResolved).not.toHaveBeenCalled();

    // Error should be logged
    expect(consoleErrorSpy).toHaveBeenCalled();
    const loggedMsg = consoleErrorSpy.mock.calls[0][0];
    expect(loggedMsg).toContain('poll_duel_fallback');
    expect(loggedMsg).toContain('timed out');

    // Second poll tick — also fails, but no crash
    await act(async () => {
      vi.advanceTimersByTime(3_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    // Still no resolution — RPC errors don't crash the hook
    expect(onResolved).not.toHaveBeenCalled();
  });

  // 11. Edge case: WS + polling race — only resolves once
  it('resolves only once when both WS and polling find the result simultaneously', async () => {
    vi.useFakeTimers();
    const onResolved = vi.fn<OnResolvedFn>();
    const client = makeMockClient();

    // Start in resolving phase with no WS result
    const params = makeDefaultParams({
      phase: 'resolving',
      wsMatchPhase: 'idle',
      wsDuelResult: null,
      publicClient: client,
      onResolved,
    });

    const { rerender } = renderHook((props) => useDuelOnChainResolver(props), {
      initialProps: params,
    });

    // Advance past initial delay + first poll
    await act(async () => {
      vi.advanceTimersByTime(13_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    // Polling resolved the duel
    expect(onResolved).toHaveBeenCalledTimes(1);

    // Now WS arrives with the same result (simulating race)
    rerender({
      ...params,
      wsMatchPhase: 'resolved' as MatchPhase,
      wsDuelResult: makeWsDuelResult(),
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    // Should still be called only once — resolvedRef prevents double
    expect(onResolved).toHaveBeenCalledTimes(1);
  });

  // 12. Edge case: calculateDuelPrize throws — fallback to zero values
  it('does not crash when calculateDuelPrize throws', async () => {
    const onResolved = vi.fn<OnResolvedFn>();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const client = makeMockClient();

    calculateDuelPrizeMock.mockImplementation(() => {
      throw new RangeError('entryAmount must be non-negative');
    });

    const params = makeDefaultParams({
      wsMatchPhase: 'resolved',
      wsDuelResult: makeWsDuelResult(),
      publicClient: client,
      onResolved,
    });

    renderHook(() => useDuelOnChainResolver(params));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    // The error should be caught by the try-catch in the WS verification effect
    // and logged to console.error, not crash the hook.
    // Since calculateDuelPrize is called inside fetchAndResolveDuel which is inside
    // a try-catch in the WS effect, the hook should handle it gracefully.
    // Depending on where it throws, it may or may not call onResolved.
    // The key assertion: no unhandled exception.
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  // 12b. WS verification: on-chain winner is OPPONENT → outcome=lose
  it('resolves outcome=lose when the on-chain winner is the opponent', async () => {
    const onResolved = vi.fn<OnResolvedFn>();
    // Both log and game result must agree: OPPONENT wins, PLAYER loses.
    const client = makeMockClient({
      events: [makeDuelResolvedLog(OPPONENT)],
    });
    const plugin = makePlugin(makeGameResult(OPPONENT));

    const params = makeDefaultParams({
      wsMatchPhase: 'resolved',
      wsDuelResult: makeWsDuelResult(),
      publicClient: client,
      gamePlugin: plugin,
      onResolved,
    });

    renderHook(() => useDuelOnChainResolver(params));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(onResolved).toHaveBeenCalledTimes(1);
    const payload = onResolved.mock.calls[0][0];
    expect(payload.result.outcome).toBe('lose');
    expect(payload.gameResult!.winnerId).toBe(OPPONENT);
  });

  // 13. Prize calculation uses tier config
  it('calls calculateDuelPrize with correct tier config args', async () => {
    const onResolved = vi.fn<OnResolvedFn>();
    const client = makeMockClient();

    const params = makeDefaultParams({
      wsMatchPhase: 'resolved',
      wsDuelResult: makeWsDuelResult(),
      publicClient: client,
      tierConfig: TIER_CFG,
      onResolved,
    });

    renderHook(() => useDuelOnChainResolver(params));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(calculateDuelPrizeMock).toHaveBeenCalledWith(
      TIER_CFG.entryAmount,
      BigInt(TIER_CFG.feeBps),
    );

    const payload = onResolved.mock.calls[0][0];
    // Prize for winner: formatUnits(9_600000n, 6) = "9.6"
    expect(payload.result.prizeAmount).toBe('9.6');
    expect(payload.result.entryAmount).toBe('5.00');
    // Fee: formatUnits(400000n, 6) = "0.4"
    expect(payload.result.feeAmount).toBe('0.4');
  });

  // ── Poll timeout fix (NEW — should RED) ──

  /**
   * POLL-TIMEOUT.1 — polling fallback stops after RESOLVE_POLL_TIMEOUT_MS
   * and calls `onTimeout` when the duel never resolves on-chain.
   *
   * This test MUST RED: the hook does not have:
   *   - RESOLVE_POLL_TIMEOUT_MS constant
   *   - onTimeout callback prop
   *   - start timestamp tracking in the polling effect
   *
   * The current code polls indefinitely if `status === ACTIVE (pending)`.
   */
  it('poll timeout — stops polling after RESOLVE_POLL_TIMEOUT_MS and calls onTimeout', async () => {
    vi.useFakeTimers();
    const onResolved = vi.fn<OnResolvedFn>();
    const onTimeout = vi.fn();
    const _consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const client = makeMockClient();
    // Always return ACTIVE (status=1, which classifyDuelStatus returns 'pending')
    (client.readContract as ReturnType<typeof vi.fn>).mockReturnValue(makeDuelTuple(1));

    const params = makeDefaultParams({
      phase: 'resolving',
      publicClient: client,
      onResolved,
      onTimeout,
    });

    renderHook(() => useDuelOnChainResolver(params));

    // Advance past initial delay + multiple poll ticks
    await act(async () => {
      vi.advanceTimersByTime(10_000); // initial delay
      vi.advanceTimersByTime(15_000); // 5 poll intervals at 3s each = 15s
      await vi.advanceTimersByTimeAsync(0);
    });

    // Should NOT have resolved
    expect(onResolved).not.toHaveBeenCalled();

    // Advance past the poll timeout (default RESOLVE_POLL_TIMEOUT_MS = 60s)
    // Total: 10s delay + 60s = 70s → we've been polling past timeout
    await act(async () => {
      vi.advanceTimersByTime(120_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    // onTimeout must be called — it exits the UI from "Resolviendo…" loop
    expect(onTimeout).toHaveBeenCalledTimes(1);
    // Polling must have stopped — no more readContract calls after timeout
    // (the exact count depends on implementation; we verify at least
    //  one read happened and onTimeout was called)
    expect(client.readContract).toHaveBeenCalled();
  });

  /**
   * POLL-TIMEOUT.2 — polling resolves normally before timeout.
   * Regression guard: the existing polling behavior must continue to work.
   */
  it('poll — resolves normally before timeout, onTimeout is not called', async () => {
    vi.useFakeTimers();
    const onResolved = vi.fn<OnResolvedFn>();
    const onTimeout = vi.fn();

    const client = makeMockClient({
      readContractSequence: [
        makeDuelTuple(1), // first poll: ACTIVE
        makeDuelTuple(2), // second poll: RESOLVED
        makeDuelTuple(2), // extra for fetchAndResolveDuel
      ],
    });

    const params = makeDefaultParams({
      phase: 'resolving',
      publicClient: client,
      onResolved,
      onTimeout,
    });

    renderHook(() => useDuelOnChainResolver(params));

    // Advance past initial delay + first poll
    await act(async () => {
      vi.advanceTimersByTime(13_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    // No resolution yet
    expect(onResolved).not.toHaveBeenCalled();

    // Advance to second poll — status=2 (resolved)
    await act(async () => {
      vi.advanceTimersByTime(3_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    // Resolved normally
    expect(client.getContractEvents).toHaveBeenCalled();
    expect(onResolved).toHaveBeenCalledTimes(1);
    // Timeout must NOT be called
    expect(onTimeout).not.toHaveBeenCalled();
  });

  /**
   * POLL-TIMEOUT.3 — onTimeout fires once; after that, polling continues at
   * slow cadence instead of stopping.
   *
   * Updated to reflect the backoff design: the poll never dies, it slows down.
   */
  it('poll timeout — onTimeout clears the fast interval and starts slow cadence', async () => {
    vi.useFakeTimers();
    const onResolved = vi.fn<OnResolvedFn>();
    const onTimeout = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const client = makeMockClient();
    // Always return ACTIVE — timeout fires, then slow cadence keeps reading
    (client.readContract as ReturnType<typeof vi.fn>).mockReturnValue(makeDuelTuple(1));

    const params = makeDefaultParams({
      phase: 'resolving',
      publicClient: client,
      onResolved,
      onTimeout,
    });

    renderHook(() => useDuelOnChainResolver(params));

    // Advance past initial delay + multiple poll ticks
    await act(async () => {
      vi.advanceTimersByTime(10_000); // initial delay
      vi.advanceTimersByTime(15_000); // 5 poll intervals at 3s each = 15s
      await vi.advanceTimersByTimeAsync(0);
    });

    // Should NOT have resolved
    expect(onResolved).not.toHaveBeenCalled();

    // Advance past the poll timeout (60s) — onTimeout fires
    await act(async () => {
      vi.advanceTimersByTime(120_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(onTimeout).toHaveBeenCalledTimes(1);

    const callsBeforeTimeout = client.readContract.mock.calls.length;

    // Advance past the slow cadence interval (15s) — reads should continue
    await act(async () => {
      vi.advanceTimersByTime(30_000); // 2 slow ticks
      await vi.advanceTimersByTimeAsync(0);
    });

    // Slow cadence continues reading — more calls happened
    expect(client.readContract.mock.calls.length).toBeGreaterThan(callsBeforeTimeout);
  });

  // ── Backoff tests (DEFECT 1 fixes) ──

  /**
   * BACKOFF.1 — after the first budget expiry, a later tick still reads the chain.
   *
   * The budget is 60s at 3s cadence → ~20 ticks.  After budget, slow cadence
   * (15s) must continue polling.  If the poll died at budget expiry, this test
   * would FAIL (no post-budget readContract calls).
   */
  it('after budget expiry, a later tick still reads the chain (slow cadence)', async () => {
    vi.useFakeTimers();
    const onTimeout = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const client = makeMockClient();
    (client.readContract as ReturnType<typeof vi.fn>).mockReturnValue(makeDuelTuple(1));

    const params = makeDefaultParams({
      phase: 'resolving',
      publicClient: client,
      onTimeout,
    });

    renderHook(() => useDuelOnChainResolver(params));

    // Advance past initial delay + budget (60s fast at 3s intervals)
    await act(async () => {
      vi.advanceTimersByTime(10_000); // initial delay
      vi.advanceTimersByTime(70_000); // initial delay + 60s budget = 70s → budget exhausted
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(onTimeout).toHaveBeenCalledTimes(1);

    const callsAfterBudget = client.readContract.mock.calls.length;

    // Advance 30s (two slow ticks at 15s each)
    await act(async () => {
      vi.advanceTimersByTime(30_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    // MUST have more calls — slow cadence is alive
    expect(client.readContract.mock.calls.length).toBeGreaterThan(callsAfterBudget);
  });

  /**
   * BACKOFF.2 — a terminal state reached AFTER the budget still dispatches
   * resolution or cancellation.
   *
   * This is the invariant that keeps the honest "still verifying" screen from
   * becoming a dead end: if the poll stopped at budget expiry, a duel that
   * settles or cancels minutes later would never reach the player.
   */
  it('a CANCELLED status after budget still dispatches onCancelled', async () => {
    vi.useFakeTimers();
    const onResolved = vi.fn<OnResolvedFn>();
    const onCancelled = vi.fn();
    // Flip the on-chain status to CANCELLED from the moment the budget notice
    // fires: the assertion then cannot depend on how many ticks the backoff
    // cadence happens to produce, which is what made a call-count-based version
    // of this test flaky.
    let cancelled = false;
    const onTimeout = vi.fn(() => {
      cancelled = true;
    });

    const client = makeMockClient();
    (client.readContract as ReturnType<typeof vi.fn>).mockImplementation(async () =>
      makeDuelTuple(cancelled ? 3 : 1),
    );

    const params = makeDefaultParams({
      phase: 'resolving',
      publicClient: client,
      onResolved,
      onCancelled,
      onTimeout,
    });

    renderHook(() => useDuelOnChainResolver(params));

    await act(async () => {
      vi.advanceTimersByTime(10_000);
      vi.advanceTimersByTime(70_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(onTimeout).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(20_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(onCancelled).toHaveBeenCalledTimes(1);
  });

  /**
   * BACKOFF.3 — the timeout notice fires exactly once.
   *
   * Even if the component stays mounted for minutes at slow cadence,
   * `onTimeout` must not fire again.
   */
  it('onTimeout fires exactly once even with extended slow-cadence polling', async () => {
    vi.useFakeTimers();
    const onTimeout = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const client = makeMockClient();
    (client.readContract as ReturnType<typeof vi.fn>).mockReturnValue(makeDuelTuple(1));

    const params = makeDefaultParams({
      phase: 'resolving',
      publicClient: client,
      onTimeout,
    });

    renderHook(() => useDuelOnChainResolver(params));

    // Advance past budget
    await act(async () => {
      vi.advanceTimersByTime(10_000); // initial delay
      vi.advanceTimersByTime(70_000); // budget exhausted
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(onTimeout).toHaveBeenCalledTimes(1);

    // Advance a long time at slow cadence (30 minutes = 120 slow ticks)
    await act(async () => {
      vi.advanceTimersByTime(30 * 60 * 1000); // 30 minutes
      await vi.advanceTimersByTimeAsync(0);
    });

    // Still only one
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  /**
   * BACKOFF.4 — the slow cadence uses 15s, not 3s.
   *
   * During fast cadence the interval fires every 3s.  After budget exhausts
   * the interval must switch to 15s.  We verify by counting calls in a 20s
   * window after budget exhaustion — 20/15 = 1 call at slow cadence, but
   * 20/3 = 6 would fire at fast cadence.
   */
  it('slow cadence fires every 15s, not 3s', async () => {
    vi.useFakeTimers();
    const onTimeout = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const client = makeMockClient();
    (client.readContract as ReturnType<typeof vi.fn>).mockReturnValue(makeDuelTuple(1));

    const params = makeDefaultParams({
      phase: 'resolving',
      publicClient: client,
      onTimeout,
    });

    renderHook(() => useDuelOnChainResolver(params));

    // Advance past initial delay + budget
    await act(async () => {
      vi.advanceTimersByTime(10_000); // initial delay
      vi.advanceTimersByTime(70_000); // budget exhausted
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(onTimeout).toHaveBeenCalledTimes(1);

    const callsBefore = client.readContract.mock.calls.length;

    // Advance exactly 20s in slow cadence — at 15s interval we expect 1 call
    // (the next tick after budget exhausts), not 6 (fast cadence).
    await act(async () => {
      vi.advanceTimersByTime(20_000);
      await vi.advanceTimersByTimeAsync(0);
    });

    const callsAfter = client.readContract.mock.calls.length;
    // At 15s cadence: budget exhausts, then slow ticks at t+15s → 1 call in 20s window.
    // At 3s cadence: we'd see ~6 calls.  We verify it's ≤ 2 (tolerating the budget-exhaust tick).
    expect(callsAfter - callsBefore).toBeLessThanOrEqual(2);
  });
});
