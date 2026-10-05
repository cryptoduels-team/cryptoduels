/**
 * Golden decoder tests for vault duel events.
 *
 * Real duel events captured from a live Ronin network (raw viem `Log` shape,
 * full provenance) are replayed through the exact decoder EventProcessor uses
 * in production — viem `decodeEventLog` with the worker vault ABI — and the
 * decoded duel facts (winner, seed, prize, fee, players) are pinned to
 * committed golden files.
 *
 * Guards against silent schema drift between the deployed vault contract and
 * the worker's event decoding: any change in event signatures or argument
 * layout fails here with a readable JSON diff.
 *
 * Workflow: when decoded output legitimately changes (contract upgrade, ABI
 * update), regenerate with `pnpm --filter worker exec vitest run -u
 * tests/golden` and review the JSON diff like code.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameType } from '@cryptoduels/shared/types/duel';
import { decodeEventLog } from 'viem';
import { describe, expect, it } from 'vitest';
import { vaultAbi } from '../../src/operator/abi.js';
import { canonicalJson } from './golden-json.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAPTURED_DUEL_EVENTS_DIR = path.join(__dirname, 'captured-duel-events', 'saigon');
const PINNED_DECODER_OUTPUT_DIR = path.join(__dirname, 'pinned-decoder-output', 'saigon');

/** Every gameType the worker can route — mirrors the shared GameType enum. */
const KNOWN_GAME_TYPES = new Set<number>(Object.values(GameType));
/** VRF seeds are uint256 — anything at/above 2^256 is a decode anomaly. */
const MAX_UINT256 = 2n ** 256n;

/**
 * Semantic sanity on decoded duel facts: pin that the decoded values are in
 * the domain the worker expects, not just that viem returns SOMETHING.
 * Runtime type-narrowing replaces blind casts (review-bec5b615 findings),
 * and bounds are the ones verified against the real 138-seed corpus.
 */
function expectDuelFactsInDomain(duelEventName: string, args: Record<string, unknown>): void {
  if (duelEventName === 'DuelResolved' || duelEventName === 'DuelCreated') {
    const gameType = Number(args.gameType);
    if (!KNOWN_GAME_TYPES.has(gameType)) {
      throw new Error(`decoded gameType ${gameType} is not a known GameType`);
    }
  }
  if (duelEventName === 'DuelResolved') {
    if (
      typeof args.seed !== 'bigint' ||
      typeof args.prize !== 'bigint' ||
      typeof args.fee !== 'bigint'
    ) {
      throw new Error(
        `DuelResolved args types drifted: seed=${typeof args.seed} prize=${typeof args.prize} fee=${typeof args.fee} (expected bigint)`,
      );
    }
    expect(args.seed).toBeGreaterThanOrEqual(0n);
    expect(args.seed).toBeLessThan(MAX_UINT256);
    expect(args.prize).toBeGreaterThan(0n); // resolved duels always pay a prize (verified on 138 real events)
    expect(args.fee).toBeGreaterThan(0n);
    expect(args.winner).toMatch(/^0x[0-9a-fA-F]{40}$/);
  }
}

interface CaptureMeta {
  schemaVersion: number;
  chain: string;
  chainId: number;
  vaultAddress: string;
  eventName: string;
  count: number;
}

interface CapturedDuelEventFixture {
  meta: CaptureMeta;
  logs: Array<Record<string, unknown>>;
}

const capturedEventFiles = existsSync(CAPTURED_DUEL_EVENTS_DIR)
  ? readdirSync(CAPTURED_DUEL_EVENTS_DIR)
      .filter((f) => f.endsWith('.json'))
      .map(
        (f) =>
          JSON.parse(
            readFileSync(path.join(CAPTURED_DUEL_EVENTS_DIR, f), 'utf8'),
          ) as CapturedDuelEventFixture,
      )
  : [];

describe('vault duel event decoding — real chain logs through the production decoder', () => {
  it('golden fixture directory exists (fixtures are committed, not generated)', () => {
    // Loud failure on a fresh clone missing fixtures — never a silent
    // zero-test pass (R3 finding).
    expect(existsSync(CAPTURED_DUEL_EVENTS_DIR)).toBe(true);
  });

  it('captured duel event corpus exists and matches the capture schema', () => {
    expect(capturedEventFiles.length).toBeGreaterThanOrEqual(9); // every vault duel event kind
    for (const fixture of capturedEventFiles) {
      expect(fixture.meta.schemaVersion).toBe(1);
      expect(fixture.meta.chain).toBe('saigon');
      expect(Array.isArray(fixture.logs)).toBe(true);
      // Provenance consistency: the declared count matches the actual logs.
      expect(fixture.logs.length).toBe(fixture.meta.count);
    }
  });

  for (const fixture of capturedEventFiles) {
    const duelEventName = fixture.meta.eventName;

    // Zero-log fixtures (events never emitted on this chain, e.g.
    // SkillDuelDrawDecided on Saigon) produce no decode assertions — they are
    // covered by the meta-count consistency test instead of vacuous empty
    // loops (R1 finding: dead test paths inflate coverage). NOTE: `continue`,
    // never `return` — a return here exits the describe callback and silently
    // drops every fixture registered after this one.
    if (fixture.logs.length === 0) continue;

    it(`decodes real ${duelEventName} log(s) into pinned duel facts (${fixture.logs.length} log(s))`, async () => {
      const decodedDuelFacts = fixture.logs.map((log) => {
        const result = decodeEventLog({
          abi: vaultAbi,
          data: log.data as `0x${string}`,
          topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
        }) as unknown as { eventName: string; args: Record<string, unknown> };

        expectDuelFactsInDomain(duelEventName, result.args);

        return {
          blockNumber: log.blockNumber,
          logIndex: log.logIndex,
          transactionHash: log.transactionHash,
          eventName: result.eventName,
          args: result.args,
        };
      });

      await expect(canonicalJson(decodedDuelFacts)).toMatchFileSnapshot(
        path.join(PINNED_DECODER_OUTPUT_DIR, `${duelEventName}.decoded.golden.json`),
      );
    });

    it(`every real ${duelEventName} log decodes under its declared event name`, () => {
      for (const log of fixture.logs) {
        const result = decodeEventLog({
          abi: vaultAbi,
          data: log.data as `0x${string}`,
          topics: log.topics as [`0x${string}`, ...`0x${string}`[]],
        }) as unknown as { eventName: string; args: Record<string, unknown> };
        expect(result.eventName).toBe(duelEventName);
        expectDuelFactsInDomain(duelEventName, result.args);
      }
    });
  }
});
