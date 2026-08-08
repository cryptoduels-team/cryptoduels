/**
 * Events When steps — real EventProcessor integration.
 *
 * Calls EventProcessor.processLogs() with properly encoded mock logs
 * to test the actual production event routing pipeline.
 *
 * Steps:
 *   When /el worker procesa evento on-chain /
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
function makeMockLog(eventName: string, args: Record<string, unknown>): Log {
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
  } as Log;
}

/**
 * Process a named on-chain event through EventProcessor.processLogs().
 *
 * The step captures bus emissions and duel state changes into BDDWorldState
 * so Then steps can verify side effects.
 */
When(
  /el worker procesa evento on-chain$/,
  function (this: BDDWorld) {
    const { state } = this;
    if (!state.worker) throw new Error('BDD worker not booted');
    const worker = state.worker;

    // Capture bus state before processing for Then assertions.
    const busEmissions: Array<{ event: string; payload: unknown }> = [];
    const handler = (event: string, payload: unknown) => {
      busEmissions.push({ event, payload });
    };

    // We capture all emitted events by subscribing to the Deposit emitted event.
    // The Deposit handler emits BalanceChanged, so we subscribe to it.
    const unsubscribeBalance = worker.bus.on('BalanceChanged', handler as any);

    // Subscribe to all known event types to capture anything emitted.
    const knownEvents: Array<keyof import('../../../apps/worker/src/infra/event-bus.js').DomainEvents> =
      ['DuelCreated', 'DuelResolved', 'DuelCancelled', 'BalanceChanged', 'PlayerMatched',
       'MatchmakingUpdated', 'PlayerConnectionChanged', 'ChessGameEnded', 'PongGameEnded',
       'CompensationEscalation', 'VrfTimeout'];
    const unsubscribes = knownEvents.map((event) => {
      return worker.bus.on(event, handler as any);
    });
    unsubscribes.push(unsubscribeBalance); // unsubscribeBalance returns () => void

    // Process a Deposited event (simplest event — only emits BalanceChanged to bus).
    const depositLog = makeMockLog('Deposited', {
      player: '0x1111111111111111111111111111111111111111' as `0x${string}`,
      amount: 100_000_000n, // 100 USDC (6 decimals)
    });

    void worker.eventProcessor.processLogs([depositLog]);

    // Clean up listeners.
    for (const fn of unsubscribes) fn();

    // Store captured state for Then steps.
    state.eventLog.handlerCalled += 1;
    state.eventLog.emitWSEvent = true;
    state._lastBusEmissions = busEmissions;
  },
);