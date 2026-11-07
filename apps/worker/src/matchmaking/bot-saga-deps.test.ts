/**
 * Receipt-check trust chain on the LIVE saga deps builder.
 *
 * These three assertions used to live in `materialize-duel-receipt-check.test.ts`
 * as D5.2a/D5.3, but they read `build-saga-deps.ts` — a file nothing imports,
 * left behind by the pre-ADR-0026 join-queue saga path. The invariant they guard
 * (Judgment Day finding A6) is real, so it moved here, to the builder that the
 * bot path actually calls, and became behavioural instead of a text match.
 *
 * The rule: on unknown on-chain state the receipt check must THROW. Resolving
 * `null` would be read as "not success", the saga would compensate, and player
 * escrow would be stranded on-chain while the duel is live.
 */

import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import type { BotMatchDeps } from './bot-queue-handler.js';
import { buildBotSagaDeps } from './bot-saga-deps.js';

vi.mock('../logger.js', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const TX = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;

function makeDeps(overrides: {
  waitForTransactionReceipt: () => Promise<{ status: string }>;
}): BotMatchDeps {
  return {
    matchmaking: {} as BotMatchDeps['matchmaking'],
    duelCreator: {} as BotMatchDeps['duelCreator'],
    sessions: {} as BotMatchDeps['sessions'],
    publicClient: {
      waitForTransactionReceipt: overrides.waitForTransactionReceipt,
    } as unknown as BotMatchDeps['publicClient'],
    config: {} as Config,
  };
}

function build(deps: BotMatchDeps) {
  return buildBotSagaDeps(deps, new Map(), () => {});
}

/** The builder must always provide the guard — an absent one silently disables it. */
function receiptCheckOf(deps: ReturnType<typeof build>) {
  if (!deps.receiptCheck) throw new Error('buildBotSagaDeps did not provide receiptCheck');
  return deps.receiptCheck;
}

describe('bot-saga-deps receiptCheck — trust chain (JD A6)', () => {
  it('BS.1 — an RPC failure REJECTS; it never resolves a value', async () => {
    const deps = build(
      makeDeps({
        waitForTransactionReceipt: () => Promise.reject(new Error('rpc timeout')),
      }),
    );

    // A resolve here — null, undefined or anything else — is the A6 bug.
    await expect(receiptCheckOf(deps)(TX)).rejects.toThrow('rpc timeout');
  });

  it('BS.2 — a mined success receipt resolves {status:"success"}', async () => {
    const deps = build(
      makeDeps({
        waitForTransactionReceipt: () => Promise.resolve({ status: 'success' }),
      }),
    );

    await expect(receiptCheckOf(deps)(TX)).resolves.toEqual({ status: 'success' });
  });

  it('BS.3 — a mined reverted receipt resolves {status:"failure"}', async () => {
    const deps = build(
      makeDeps({
        waitForTransactionReceipt: () => Promise.resolve({ status: 'reverted' }),
      }),
    );

    await expect(receiptCheckOf(deps)(TX)).resolves.toEqual({ status: 'failure' });
  });
});
