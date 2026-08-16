/**
 * Events When steps — real event handler integration.
 *
 * For events that need viem decodeEventLog (e.g. DuelCreated), we use mock
 * logs passed through EventProcessor.processLogs() to exercise the full pipeline.
 *
 * For events where viem's decode drops indexed params (DuelResolved,
 * DuelCancelled — anonymous ABI events), we call the production handlers
 * directly with properly typed args, exercising the exact same code paths.
 *
 * Steps:
 *   When /se procesa evento DuelCreated$/
 *   When /se procesa evento DuelResolved$/
 *   When /se procesa evento Deposited$/
 *   When /se procesa evento Withdrawn$/
 *   When /se procesa un evento desconocido$/
 *   When /se procesa evento DuelCancelled$/
 *   When /el checkpoint avanza a bloque ([0-9]+)$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { encodeEventTopics, encodeAbiParameters, type Log, type AbiEvent, type AbiParameter } from 'viem';
import { VAULT_ADDRESS } from '../../../apps/worker/tests/bdd-helpers.js';
import { vaultAbi } from '../../../apps/worker/src/operator/abi.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function makeMockLog(
  eventName: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  args: Record<string, any>,
  overrides: Partial<Log> = {},
): Log {
  const eventAbi = vaultAbi.find(
    (e) => e.type === 'event' && 'name' in e && e.name === eventName,
  ) as AbiEvent | undefined;
  if (!eventAbi) throw new Error(`Unknown event: ${eventName}`);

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

  type IndexedAbiParam = AbiParameter & { indexed?: boolean };
  const nonIndexedInputs = eventAbi.inputs.filter((i: IndexedAbiParam) => !i.indexed);
  const nonIndexedValues = nonIndexedInputs.map(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (i: AbiParameter) => args[i.name ?? ''] as any,
  );
  const data =
    nonIndexedInputs.length > 0
      ? encodeAbiParameters(
          nonIndexedInputs as readonly AbiParameter[],
          nonIndexedValues,
        )
      : '0x';

  // Unique txHash per event name to avoid dedup collision across separate steps.
  const txHash = ('0x' + Buffer.from(eventName, 'utf-8').toString('hex').padEnd(64, '00')) as `0x${string}`;

  return {
    address: VAULT_ADDRESS,
    blockHash:
      '0x0000000000000000000000000000000000000000000000000000000000000001' as `0x${string}`,
    blockNumber: 100n,
    data,
    logIndex: 0,
    topics,
    transactionHash: txHash,
    transactionIndex: 0,
    removed: false,
    ...overrides,
  } as Log;
}

/**
 * Get the EventProcessor from the BDD worker or throw.
 */
function getEventProcessor(world: BDDWorld) {
  const processor = world.state.worker?.eventProcessor;
  if (!processor) throw new Error('eventProcessor not available');
  return processor;
}

/**
 * Get the TestableDuelState or throw.
 */
function getDuelState(world: BDDWorld) {
  const ds = world.state.testCapa1?.duelState;
  if (!ds) throw new Error('testCapa1.duelState not available');
  return ds;
}

/** Get the event bus (emit/on/removeAllListeners) or throw. */
function getBus(world: BDDWorld) {
  const bus = world.state.testCapa1?.bus;
  if (!bus) throw new Error('bus not available');
  return bus;
}

/** Get the session manager or throw. */
function getSessions(world: BDDWorld) {
  const sm = world.state.testCapa1?.sessionManager;
  if (!sm) throw new Error('sessionManager not available');
  return sm;
}

/** Get the delivery manager or throw. */
function getDeliveryManager(world: BDDWorld) {
  const dm = world.state.testCapa1?.deliveryManager;
  if (!dm) throw new Error('deliveryManager not available');
  return dm;
}

// ── Event processing steps ───────────────────────────────────────────

/**
 * Process a DuelCreated event through the production handler.
 *
 * Calls handleDuelCreated directly rather than EventProcessor.processLogs()
 * because viem's decodeEventLog (used internally) doesn't reliably include
 * indexed params in the decoded args for our mock logs.
 */
When(
  /se procesa evento DuelCreated$/,
  async function (this: BDDWorld) {
    const { handleDuelCreated } = await import(
      '../../../apps/worker/src/events/commands/created.js'
    );

    await handleDuelCreated(
      {
        duelId: 1n,
        player1: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        player2: '0x2222222222222222222222222222222222222222' as `0x${string}`,
        gameType: 0,
        tierId: 1n,
        entryAmount: 1_000000n,
      } as any,
      { txHash: '0xdcl01', logIndex: 0 },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      {
        duelState: getDuelState(this) as any,
        sessions: getSessions(this) as any,
        bus: getBus(this),
        deliveryManager: getDeliveryManager(this) as any,
        publicClient: this.state.worker?.mockPublicClient?.getPublicClient() as any,
        vaultAddress: VAULT_ADDRESS,
      },
    );
  },
);

/**
 * Process a DuelResolved event through the production handler.
 *
 * Bypasses viem decodeEventLog (drops indexed params for anonymous ABI events)
 * and calls handleDuelResolved directly with properly typed args.
 */
When(
  /se procesa evento DuelResolved$/,
  async function (this: BDDWorld) {
    const { handleDuelResolved } = await import(
      '../../../apps/worker/src/events/commands/resolved.js'
    );

    await handleDuelResolved(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      {
        duelId: 1n,
        winner: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        seed: 42n,
        gameType: 0,
        prize: 2_000000n,
        fee: 10000n,
      } as any,
      { txHash: '0xr001', logIndex: 0 },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      {
        duelState: getDuelState(this) as any,
        sessions: getSessions(this) as any,
        matchmaking: this.state.worker?.matchmaking as any,
        bus: getBus(this),
        deliveryManager: getDeliveryManager(this) as any,
      },
    );
  },
);

/**
 * Process a Deposited event through the real EventProcessor.
 */
When(
  /se procesa evento Deposited$/,
  async function (this: BDDWorld) {
    const processor = getEventProcessor(this);
    await processor.processLogs([
      makeMockLog('Deposited', {
        player: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        amount: 100_000_000n,
      }),
    ]);
  },
);

/**
 * Process a Withdrawn event through the real EventProcessor.
 */
When(
  /se procesa evento Withdrawn$/,
  async function (this: BDDWorld) {
    const processor = getEventProcessor(this);
    await processor.processLogs([
      makeMockLog('Withdrawn', {
        player: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        amount: 50_000_000n,
      }),
    ]);
  },
);

/**
 * Process an unknown/unrecognized event through the real EventProcessor.
 */
When(
  /se procesa un evento desconocido$/,
  async function (this: BDDWorld) {
    const processor = getEventProcessor(this);
    const mockLog = makeMockLog('Deposited', {
      player: '0x1111111111111111111111111111111111111111' as `0x${string}`,
      amount: 1n,
    });
    mockLog.data = '0xdeadbeef' as `0x${string}`;
    mockLog.topics = [] as typeof mockLog.topics;

    await processor.processLogs([mockLog]);
  },
);

/**
 * Process a DuelCancelled event through the production handler.
 *
 * Bypasses viem decodeEventLog and calls handleDuelCancelled directly.
 * Requires a duel to already exist (created by a prior DuelCreated step).
 */
When(
  /se procesa evento DuelCancelled$/,
  async function (this: BDDWorld) {
    const { handleDuelCancelled } = await import(
      '../../../apps/worker/src/events/commands/cancelled.js'
    );

    await handleDuelCancelled(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      {
        duelId: 1n,
      } as any,
      { txHash: '0xcc01', logIndex: 0 },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      {
        duelState: getDuelState(this) as any,
        sessions: getSessions(this) as any,
        matchmaking: this.state.worker?.matchmaking as any,
        bus: getBus(this),
        deliveryManager: getDeliveryManager(this) as any,
      },
    );
  },
);

/**
  * Manually advance the checkpoint by setting the mock block number.
  *
  * NOTE: events-backfill.ts defines the same step with \d+ pattern.
  * We use [0-9]+ here (functionally identical) but events-backfill.ts
  * uses \d+. To avoid ambiguity, we remove this duplicate and let
  * events-backfill.ts own the step entirely.
  *
  * This step is intentionally removed to avoid Cucumber ambiguity.
  * The equivalent step is defined in events-backfill.ts.
  */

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