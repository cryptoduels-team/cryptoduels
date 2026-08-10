/**
 * Events When steps — real EventProcessor integration.
 *
 * Calls EventProcessor.processLogs() with properly encoded mock logs
 * to test the actual production event routing pipeline. No BDD fallback:
 * every step calls production code or throws.
 *
 * Steps:
 *   When /se procesa evento DuelCreated$/
 *   When /se procesa evento DuelResolved$/
 *   When /se procesa evento Deposited$/
 *   When /se procesa evento Withdrawn$/
 *   When /se procesa un evento desconocido$/
 *   When /el checkpoint avanza a bloque ([0-9]+)$/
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
function makeMockLog(
  eventName: string,
  args: Record<string, unknown>,
  overrides: Partial<Log> = {},
): Log {
  const eventAbi = vaultAbi.find(
    (e) => e.type === 'event' && 'name' in e && e.name === eventName,
  ) as AbiEvent | undefined;
  if (!eventAbi) throw new Error(`Unknown event: ${eventName}`);

  // Encode topics (event selector + indexed params).
  const topics = encodeEventTopics({
    abi: vaultAbi,
    eventName: eventName as
      | 'DuelCreated'
      | 'DuelResolved'
      | 'DuelCancelled'
      | 'Deposited'
      | 'Withdrawn'
      | 'SkillDuelResolved'
      | 'SkillDuelDraw',
    args,
  }) as [`0x${string}`, ...`0x${string}`[]];

  // Encode non-indexed params as data.
  type IndexedAbiParam = AbiParameter & { indexed?: boolean };
  const nonIndexedInputs = eventAbi.inputs.filter((i: IndexedAbiParam) => !i.indexed);
  const nonIndexedValues = nonIndexedInputs.map(
    (i: AbiParameter) => args[i.name ?? ''],
  );
  const data =
    nonIndexedInputs.length > 0
      ? encodeAbiParameters(
          nonIndexedInputs as readonly AbiParameter[],
          nonIndexedValues,
        )
      : '0x';

  return {
    address: VAULT_ADDRESS,
    blockHash:
      '0x0000000000000000000000000000000000000000000000000000000000000001' as `0x${string}`,
    blockNumber: 100n,
    data,
    logIndex: 0,
    topics,
    transactionHash:
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`,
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

// ── Event processing steps ───────────────────────────────────────────

/**
 * Process a DuelCreated event through the real EventProcessor.
 *
 * Verifies that the handler:
 *  1. Registers the duel in TestableDuelState
 *  2. Emits a DuelCreated domain event on the bus
 *  3. Notifies players via sessions
 */
When(
  /se procesa evento DuelCreated$/,
  async function (this: BDDWorld) {
    const processor = getEventProcessor(this);
    const mockLog = makeMockLog('DuelCreated', {
      duelId: 1n,
      player1: '0x1111111111111111111111111111111111111111' as `0x${string}`,
      player2: '0x2222222222222222222222222222222222222222' as `0x${string}`,
      gameType: 0,
      tierId: 1,
      entryAmount: 1_000000n,
    });

    await processor.processLogs([mockLog]);

    // State is verified in Then steps via testCapa1.duelState and testCapa1.bus
  },
);

/**
 * Process a DuelResolved event through the real EventProcessor.
 *
 * Verifies that the handler:
 *  1. Resolves the duel in TestableDuelState
 *  2. Emits a DuelResolved domain event on the bus
 *  3. Triggers matchmaking for next pair
 */
When(
  /se procesa evento DuelResolved$/,
  async function (this: BDDWorld) {
    const processor = getEventProcessor(this);
    const mockLog = makeMockLog('DuelResolved', {
      duelId: 1n,
      winner: '0x1111111111111111111111111111111111111111' as `0x${string}`,
      seed: 42n,
      gameType: 0,
      prize: 2_000000n,
      fee: 10000n,
    });

    await processor.processLogs([mockLog]);
  },
);

/**
 * Process a Deposited event through the real EventProcessor.
 *
 * Deposited events emit BalanceChanged(domain: 'deposit') on the bus.
 * No changes to duel state.
 */
When(
  /se procesa evento Deposited$/,
  async function (this: BDDWorld) {
    const processor = getEventProcessor(this);
    const mockLog = makeMockLog('Deposited', {
      player: '0x1111111111111111111111111111111111111111' as `0x${string}`,
      amount: 100_000_000n, // 100 USDC (6 decimals)
    });

    await processor.processLogs([mockLog]);

    // State is verified in Then steps via testCapa1.duelState and testCapa1.bus
  },
);

/**
 * Process a Withdrawn event through the real EventProcessor.
 *
 * Withdrawn events emit BalanceChanged(domain: 'withdrawal') on the bus.
 * No changes to duel state.
 */
When(
  /se procesa evento Withdrawn$/,
  async function (this: BDDWorld) {
    const processor = getEventProcessor(this);
    const mockLog = makeMockLog('Withdrawn', {
      player: '0x1111111111111111111111111111111111111111' as `0x${string}`,
      amount: 50_000_000n,
    });

    await processor.processLogs([mockLog]);
  },
);

/**
 * Process an unknown/unrecognized event through the real EventProcessor.
 *
 * The EventProcessor silently ignores unknown events (no switch case match).
 * This step verifies no state changes occur.
 */
When(
  /se procesa un evento desconocido$/,
  async function (this: BDDWorld) {
    const processor = getEventProcessor(this);
    const mockLog = makeMockLog('Deposited', {
      player: '0x1111111111111111111111111111111111111111' as `0x${string}`,
      amount: 1n,
    });
    // Override data to encode a mismatched signature so decode fails
    mockLog.data = '0xdeadbeef' as `0x${string}`;
    mockLog.topics = [] as typeof mockLog.topics;

    // processLogs will silently ignore the decode failure
    await processor.processLogs([mockLog]);
  },
);

/**
 * Process a DuelCancelled event through the real EventProcessor.
 *
 * DuelCancelled events emit DuelCancelled(domain: 'cancel') on the bus.
 * No changes to duel state (duel must already exist to be cancelled).
 */
When(
  /se procesa evento DuelCancelled$/,
  async function (this: BDDWorld) {
    const processor = getEventProcessor(this);
    const mockLog = makeMockLog('DuelCancelled', {
      duelId: 1n,
      player: '0x1111111111111111111111111111111111111111' as `0x${string}`,
    });

    await processor.processLogs([mockLog]);
  },
);

/**
 * Manually advance the checkpoint by setting the mock block number.
 *
 * The real EventListener uses this to determine which block range to poll.
 */
When(
  /el checkpoint avanza a bloque ([0-9]+)$/,
  function (this: BDDWorld, blockStr: string) {
    const mockClient = this.state.worker?.mockPublicClient;
    if (!mockClient) {
      throw new Error('mockPublicClient not available');
    }
    mockClient.setBlockNumber(BigInt(blockStr));
  },
);

// ── Type extension ──────────────────────────────────────────────────

/** Captured bus emissions from the last processLogs call. */
interface BDDWorldBusState {
  _lastBusEmissions?: Array<{ event: string; payload: Record<string, unknown> }>;
}

declare module '../../support/bdd-world-model.js' {
  interface BDDWorldState {
    _lastBusEmissions?: Array<{ event: string; payload: Record<string, unknown> }>;
  }
}