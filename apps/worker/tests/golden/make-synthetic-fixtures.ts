/**
 * Dev-only helper: generate SYNTHETIC interim vault duel event fixtures with
 * the exact shape of capture-golden-events.ts output, so the golden duel test
 * machinery can be validated without live RPC access. Its output must never
 * be committed as if it were captured data — real duel event fixtures come
 * exclusively from scripts/capture-golden-events.ts against a live network.
 *
 * Encoding uses the worker vault ABI directly (single source of truth), so
 * synthetic logs decode identically to real ones.
 *
 * Usage: npx tsx tests/golden/make-synthetic-fixtures.ts
 */

import { existsSync, readdirSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import type { AbiEvent, AbiParameter } from 'viem';
import { encodeAbiParameters, encodeEventTopics } from 'viem';
import { vaultAbi } from '../../src/operator/abi.js';
import { VAULT_DUEL_EVENT_NAMES } from './vault-events.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAPTURED_DUEL_EVENTS_DIR = path.join(__dirname, 'captured-duel-events', 'saigon');

const VAULT_PROXY = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e' as const;
const PLAYER1 = '0x1111111111111111111111111111111111111111';
const PLAYER2 = '0x2222222222222222222222222222222222222222';
const DUEL_WINNER = '0x3333333333333333333333333333333333333333';
const FAKE_VRF_HASH = `0x${'cd'.repeat(32)}`;

const DUEL_EVENT_SCENARIOS: Array<{
  duelEventName: string;
  args: Record<string, unknown>;
  blockNumber: number;
  logIndex: number;
}> = [
  {
    duelEventName: 'Deposited',
    args: { player: PLAYER1, amount: 5_000000n },
    blockNumber: 55_000_000,
    logIndex: 0,
  },
  {
    duelEventName: 'DuelCreated',
    args: {
      duelId: 1n,
      player1: PLAYER1,
      player2: PLAYER2,
      gameType: 0,
      tierId: 1,
      entryAmount: 1_000000n,
    },
    blockNumber: 55_000_010,
    logIndex: 0,
  },
  {
    duelEventName: 'DuelCreated',
    args: {
      duelId: 2n,
      player1: PLAYER1,
      player2: PLAYER2,
      gameType: 1,
      tierId: 1,
      entryAmount: 1_000000n,
    },
    blockNumber: 55_000_020,
    logIndex: 0,
  },
  {
    duelEventName: 'DuelCreated',
    args: {
      duelId: 3n,
      player1: PLAYER1,
      player2: PLAYER2,
      gameType: 2,
      tierId: 2,
      entryAmount: 10_000000n,
    },
    blockNumber: 55_000_030,
    logIndex: 0,
  },
  {
    duelEventName: 'DuelCreated',
    args: {
      duelId: 4n,
      player1: PLAYER1,
      player2: PLAYER2,
      gameType: 3,
      tierId: 1,
      entryAmount: 1_000000n,
    },
    blockNumber: 55_000_040,
    logIndex: 0,
  },
  {
    duelEventName: 'DuelSeedRequested',
    args: { duelId: 4n, requestHash: FAKE_VRF_HASH },
    blockNumber: 55_000_045,
    logIndex: 0,
  },
  {
    duelEventName: 'DuelResolved',
    args: {
      duelId: 1n,
      winner: DUEL_WINNER,
      seed: 123456789n,
      gameType: 0,
      prize: 1_900000n,
      fee: 100000n,
    },
    blockNumber: 55_000_100,
    logIndex: 1,
  },
  {
    duelEventName: 'DuelResolved',
    args: { duelId: 2n, winner: PLAYER1, seed: 42n, gameType: 1, prize: 1_900000n, fee: 100000n },
    blockNumber: 55_000_200,
    logIndex: 0,
  },
  { duelEventName: 'DuelCancelled', args: { duelId: 3n }, blockNumber: 55_000_300, logIndex: 0 },
  {
    duelEventName: 'Withdrawn',
    args: { player: PLAYER1, amount: 3_900000n },
    blockNumber: 55_000_400,
    logIndex: 0,
  },
  {
    duelEventName: 'SkillDuelResolved',
    args: {
      duelId: 4n,
      winner: PLAYER1,
      replayHash: FAKE_VRF_HASH,
      gameType: 3,
      prize: 1_900000n,
      fee: 100000n,
    },
    blockNumber: 55_000_500,
    logIndex: 0,
  },
  {
    duelEventName: 'SkillDuelDrawDecided',
    args: {
      duelId: 5n,
      winner: 1,
      replayHash: FAKE_VRF_HASH,
      gameType: 3,
      prize: 1_900000n,
      fee: 100000n,
      seed: 777n,
    },
    blockNumber: 55_000_600,
    logIndex: 0,
  },
  {
    duelEventName: 'DuelSeedStored',
    args: { duelId: 5n, seed: 777n },
    blockNumber: 55_000_610,
    logIndex: 0,
  },
];

/** Encode a duel event into the exact viem Log shape using the worker vault ABI. */
function buildCapturedDuelEventLog(
  duelEventName: string,
  args: Record<string, unknown>,
  blockNumber: number,
  logIndex: number,
): Record<string, unknown> {
  // Cast at the boundary: vaultAbi is a const tuple whose members carry
  // `anonymous: false`, which does not structurally match the wider AbiEvent
  // type from viem (same cast pattern as processor-test-helpers.ts).
  const duelEventAbi = vaultAbi.find(
    (e) => e.type === 'event' && 'name' in e && e.name === duelEventName,
  ) as AbiEvent | undefined;
  if (!duelEventAbi) throw new Error(`Unknown duel event: ${duelEventName}`);

  const topics = encodeEventTopics({
    abi: vaultAbi,
    eventName: duelEventName as never,
    args: args as never,
  }) as [`0x${string}`, ...`0x${string}`[]];

  const nonIndexedInputs = duelEventAbi.inputs.filter(
    (i: AbiParameter & { indexed?: boolean }) => !i.indexed,
  ) as AbiParameter[];
  const data =
    nonIndexedInputs.length > 0
      ? encodeAbiParameters(
          nonIndexedInputs,
          nonIndexedInputs.map((i) => args[i.name ?? ''] as never),
        )
      : '0x';

  return {
    address: VAULT_PROXY,
    blockHash: `0x${blockNumber.toString(16).padStart(64, 'b')}`,
    blockNumber: blockNumber.toString(),
    data,
    logIndex,
    topics,
    transactionHash: `0x${(blockNumber * 31 + logIndex).toString(16).padStart(64, 'a')}`,
    transactionIndex: 0,
    removed: false,
  };
}

async function main(): Promise<void> {
  // Hard guard (R1 finding: a destructive rm against real captured data is
  // one accidental run away). This tool never runs in CI/production.
  if (process.env.CI === 'true' || process.env.NODE_ENV === 'production') {
    throw new Error('make-synthetic-fixtures.ts is dev-only — refusing to run in CI/production');
  }
  if (existsSync(CAPTURED_DUEL_EVENTS_DIR)) {
    const hasData = readdirSync(CAPTURED_DUEL_EVENTS_DIR, { recursive: true }).some((f) =>
      String(f).endsWith('.json'),
    );
    if (hasData && !process.argv.includes('--i-know-these-are-interim')) {
      throw new Error(
        'captured-duel-events/ already holds data. Pass --i-know-these-are-interim ' +
          'to overwrite interim synthetic fixtures (never commit them as captured data).',
      );
    }
  }
  await rm(CAPTURED_DUEL_EVENTS_DIR, { recursive: true, force: true });
  await mkdir(CAPTURED_DUEL_EVENTS_DIR, { recursive: true });

  const logsByDuelEvent = new Map<string, ReturnType<typeof buildCapturedDuelEventLog>[]>();
  for (const scenario of DUEL_EVENT_SCENARIOS) {
    const logs = logsByDuelEvent.get(scenario.duelEventName) ?? [];
    logs.push(
      buildCapturedDuelEventLog(
        scenario.duelEventName,
        scenario.args,
        scenario.blockNumber,
        scenario.logIndex,
      ),
    );
    logsByDuelEvent.set(scenario.duelEventName, logs);
  }

  for (const duelEventName of VAULT_DUEL_EVENT_NAMES) {
    const logs = logsByDuelEvent.get(duelEventName) ?? [];
    const meta = {
      schemaVersion: 1,
      chain: 'saigon',
      chainId: 2021,
      source: 'synthetic interim',
      vaultAddress: VAULT_PROXY,
      eventName: duelEventName,
      fromBlock: '55000000',
      toBlock: '55000620',
      capturedAt: new Date().toISOString(),
      count: logs.length,
    };
    await writeFile(
      path.join(CAPTURED_DUEL_EVENTS_DIR, `${duelEventName}.json`),
      `${JSON.stringify({ meta, logs }, null, 2)}\n`,
    );
  }
  console.log('Synthetic vault duel event fixtures written to', CAPTURED_DUEL_EVENTS_DIR);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
