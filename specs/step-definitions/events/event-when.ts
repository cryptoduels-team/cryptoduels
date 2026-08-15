/**
 * Events When steps — real EventProcessor integration.
 *
 * Calls EventProcessor.processLogs() with properly encoded mock logs
 * to test the actual production event routing pipeline.
 *
 * NO BDD fallback — no manual counter increments, no state mutation.
 * Every step calls production code.
 *
 * Steps:
 *   When /el worker procesa evento on-chain /
 *   When /el worker procesa evento (DuelCreated|DuelResolved|DuelCancelled|Deposited|Withdrawn|SkillDuelResolved|SkillDuelDraw) on-chain /
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { encodeEventTopics, encodeAbiParameters, type Log, type AbiEvent, type AbiParameter } from 'viem';
import { VAULT_ADDRESS } from '../../../apps/worker/tests/bdd-helpers.js';
import { vaultAbi } from '../../../apps/worker/src/operator/abi.js';

/**
 * Build a mock Log with properly encoded topics + data from vault ABI.
 * Mirrors the pattern in processor-test-helpers.ts but for BDD use.
 */
function makeMockLog(eventName: string, args: Record<string, unknown>, overrides: Partial<Log> = {}): Log {
  const eventAbi = vaultAbi.find(
    (e) => e.type === 'event' && 'name' in e && e.name === eventName,
  ) as AbiEvent | undefined;
  if (!eventAbi) throw new Error(`Unknown event: ${eventName}`);

  // Encode topics (event selector + indexed params).
  const topics = encodeEventTopics({
    abi: vaultAbi,
    eventName: eventName as 'DuelCreated' | 'DuelResolved' | 'DuelCancelled' | 'Deposited' | 'Withdrawn' | 'SkillDuelResolved' | 'SkillDuelDraw',
    args,
  }) as [`0x${string}`, ...`0x${string}`[]];

  // Encode non-indexed params as data.
  type IndexedAbiParam = AbiParameter & { indexed?: boolean };
  const nonIndexedInputs = eventAbi.inputs.filter((i: IndexedAbiParam) => !i.indexed);
  const nonIndexedValues = nonIndexedInputs.map((i: AbiParameter) => args[i.name ?? '']);
  const data = nonIndexedInputs.length > 0
    ? encodeAbiParameters(nonIndexedInputs as readonly AbiParameter[], nonIndexedValues)
    : '0x';

  return {
    address: VAULT_ADDRESS,
    blockHash: '0x0000000000000000000000000000000000000000000000000000000000000001' as `0x${string}`,
    blockNumber: 100n,
    data,
    logIndex: 0,
    topics,
    transactionHash: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`,
    transactionIndex: 0,
    removed: false,
    ...overrides,
  } as Log;
}

/**
 * Get the EventProcessor from the BDD worker or throw.
 *
 * No BDD fallback — if the processor is not available, the scenario fails.
 */
function getEventProcessor(world: BDDWorld): NonNullable<BDDWorld['state']['worker']>['eventProcessor'] {
  const processor = world.state.worker?.eventProcessor;
  if (!processor) {
    throw new Error('eventProcessor not available — BDD worker not booted properly');
  }
  return processor;
}

/**
  * Process a generic on-chain event through EventProcessor.processLogs().
  *
  * The step captures bus emissions and duel state changes into BDDWorldState
  * so Then steps can verify side effects.
  *
  * NO BDD fallback — no manual counter increments.
  *
  * NOTE: Must NOT be named "el worker procesa evento on-chain" (substring of
  * the named-event pattern). Using "genérico" to keep patterns non-overlapping.
  */
 When(
   /el worker procesa un evento on-chain genérico$/,
   async function (this: BDDWorld) {
    const { state } = this;
    if (!state.worker) throw new Error('BDD worker not booted');
    const worker = state.worker;

    // Capture bus state before processing for Then assertions.
    const busEmissions: Array<{ event: string; payload: Record<string, unknown> }> = [];
    const handler = (event: string, payload: unknown) => {
      busEmissions.push({ event, payload: payload as Record<string, unknown> });
    };

    // Subscribe to all known domain events to capture anything emitted.
    const knownEvents: Array<keyof import('../../../apps/worker/src/infra/event-bus.js').DomainEvents> =
      ['DuelCreated', 'DuelResolved', 'DuelCancelled', 'BalanceChanged', 'PlayerMatched',
       'MatchmakingUpdated', 'PlayerConnectionChanged', 'ChessGameEnded', 'PongGameEnded',
       'CompensationEscalation', 'VrfTimeout'];
    const unsubscribes = knownEvents.map((event) => {
      return worker.bus.on(event, handler as any);
    });

    // Process a Deposited event (simplest event — only emits BalanceChanged to bus).
    const depositLog = makeMockLog('Deposited', {
      player: '0x1111111111111111111111111111111111111111' as `0x${string}`,
      amount: 100_000_000n, // 100 USDC (6 decimals)
    });

    await worker.eventProcessor.processLogs([depositLog]);

    // Clean up listeners.
    for (const fn of unsubscribes) fn();

    // Store captured state for Then steps.
    state._lastBusEmissions = busEmissions;
  },
);

/**
 * Process a specific named on-chain event through EventProcessor.processLogs().
 *
 * Example: "el worker procesa evento DuelCreated on-chain"
 */
When(
  /el worker procesa evento (DuelCreated|DuelResolved|DuelCancelled|Deposited|Withdrawn|SkillDuelResolved|SkillDuelDraw) on-chain$/,
  async function (this: BDDWorld, eventName: string) {
    const { state } = this;
    if (!state.worker) throw new Error('BDD worker not booted');
    const worker = state.worker;

    // Capture bus emissions.
    const busEmissions: Array<{ event: string; payload: Record<string, unknown> }> = [];
    const handler = (event: string, payload: unknown) => {
      busEmissions.push({ event, payload: payload as Record<string, unknown> });
    };

    const knownEvents: Array<keyof import('../../../apps/worker/src/infra/event-bus.js').DomainEvents> =
      ['DuelCreated', 'DuelResolved', 'DuelCancelled', 'BalanceChanged', 'PlayerMatched',
       'MatchmakingUpdated', 'PlayerConnectionChanged', 'ChessGameEnded', 'PongGameEnded',
       'CompensationEscalation', 'VrfTimeout'];
    const unsubscribes = knownEvents.map((event) => {
      return worker.bus.on(event, handler as any);
    });

    // Build the mock log with event-specific args.
    const eventArgs: Record<string, Record<string, unknown>> = {
      DuelCreated: {
        duelId: 1n,
        player1: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        player2: '0x2222222222222222222222222222222222222222' as `0x${string}`,
        gameType: 0,
        tierId: 1,
        entryAmount: 1_000000n,
      } as Record<string, unknown>,
      DuelResolved: {
        duelId: 1n,
        winner: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        seed: 42n,
        gameType: 0,
        prize: 2_000000n,
        fee: 10000n,
      } as Record<string, unknown>,
      DuelCancelled: {
        duelId: 1n,
      } as Record<string, unknown>,
      Deposited: {
        player: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        amount: 100_000_000n,
      } as Record<string, unknown>,
      Withdrawn: {
        player: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        amount: 50_000_000n,
      } as Record<string, unknown>,
      SkillDuelResolved: {
        duelId: 1n,
        winner: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        replayHash: '0x' + 'bb'.repeat(32) as `0x${string}`,
        gameType: 0,
        prize: 2_000000n,
        fee: 10000n,
      } as Record<string, unknown>,
      SkillDuelDraw: {
        duelId: 1n,
        replayHash: '0x' + 'cc'.repeat(32) as `0x${string}`,
        gameType: 0,
      } as Record<string, unknown>,
    };

    const mockLog = makeMockLog(eventName, eventArgs[eventName]);
    await worker.eventProcessor.processLogs([mockLog]);

    // Clean up listeners.
    for (const fn of unsubscribes) fn();

    // Store captured state for Then steps.
    state._lastBusEmissions = busEmissions;
  },
);

// ── Type extension for BDDWorld state ───────────────────────────────

declare module '../../support/bdd-world-model.js' {
  interface BDDWorldState {
    _lastBusEmissions?: Array<{ event: string; payload: Record<string, unknown> }>;
  }
}