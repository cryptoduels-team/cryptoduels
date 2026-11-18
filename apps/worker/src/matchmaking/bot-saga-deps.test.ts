/**
 * Verify buildBotSagaDeps returns a valid SagaDeps under ADR-0036.
 *
 * After ADR-0036 (queue-entry-payments T4), buildBotSagaDeps no longer
 * provides duelCreator, receiptCheck, onReceiptSuccess, or fencingToken.
 * The saga is a notification flow: matchmaking + sessions + bus.
 */

import { describe, expect, it } from 'vitest';
import type { Config } from '../config.js';
import type { BotMatchDeps } from './bot-queue-handler.js';
import { buildBotSagaDeps } from './bot-saga-deps.js';

function makeDeps(overrides: Partial<BotMatchDeps> = {}): BotMatchDeps {
  return {
    matchmaking: {} as BotMatchDeps['matchmaking'],
    duelCreator: {} as BotMatchDeps['duelCreator'],
    sessions: {} as BotMatchDeps['sessions'],
    publicClient: {} as BotMatchDeps['publicClient'],
    config: {} as Config,
    ...overrides,
  };
}

function build(deps: BotMatchDeps) {
  return buildBotSagaDeps(deps, new Map(), () => {});
}

describe('bot-saga-deps — ADR-0036 (notification-only saga)', () => {
  it('BS.1 — buildBotSagaDeps provides matchmaking, sessions, onCompensationRequeue', () => {
    const sagaDeps = build(makeDeps());

    expect(sagaDeps.matchmaking).toBeDefined();
    expect(sagaDeps.sessions).toBeDefined();
    expect(sagaDeps.onCompensationRequeue).toBeDefined();
  });

  it('BS.2 — buildBotSagaDeps does NOT provide removed fields', () => {
    const sagaDeps = build(makeDeps());

    // These fields no longer exist on SagaDeps after ADR-0036
    expect((sagaDeps as any).duelCreator).toBeUndefined();
    expect((sagaDeps as any).receiptCheck).toBeUndefined();
    expect((sagaDeps as any).onReceiptSuccess).toBeUndefined();
    expect((sagaDeps as any).fencingToken).toBeUndefined();
  });
});
