/** wide-logger.ts — canonical wide-event logger. Each helper proxies a typed
 *  event to logger.{info,error,warn,debug} with `wide:<domain>:<verb>` action
 *  + the event payload serialized as Record.
 *
 *  These tests used to mock the logger. That asserted the call the test itself
 *  had set up, so it passed even if `wideLogger` emitted nothing at all. They now
 *  observe the real wide event through the seam, which is the contract that
 *  matters: level, action and payload as the worker actually emits them
 *  (docs/testing/TESTING-GUIDELINES.md T1). */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  captureWideEvents,
  type WideEventCapture,
} from '../__tests__/factories/wide-event-capture.js';
import { wideLogger } from './wide-logger.js';

let capture: WideEventCapture;

beforeEach(() => {
  capture = captureWideEvents();
});

afterEach(() => {
  capture.stop();
});

describe('wideLogger — duelResolved', () => {
  it('WL.1 — emits one info event with action "wide:duel:resolved" and the full payload', () => {
    const event = {
      duelId: 'duel-1',
      winner: '0xwinneraaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`,
      loser: '0xloserbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`,
      gameType: 0 as const,
      tierId: 1,
      entryAmount: '1000000',
      prize: '1940000',
      seed: '0xseed',
      durationMs: 8000,
      txHash: '0xabc',
    };
    wideLogger.duelResolved(event);

    expect(capture.fields('info', 'wide:duel:resolved')).toEqual([event]);
    expect(capture.events).toHaveLength(1);
  });
});

describe('wideLogger — matchCreated', () => {
  it('WL.2 — emits one info event with action "wide:match:created" and the full payload', () => {
    const event = {
      player1: '0xa' as `0x${string}`,
      player2: '0xb' as `0x${string}`,
      tierId: 1,
      gameType: 0 as const,
      player1WaitMs: 1000,
      player2WaitMs: 200,
      queueDepthBefore: 2,
      queueDepthAfter: 0,
    };
    wideLogger.matchCreated(event);

    expect(capture.fields('info', 'wide:match:created')).toEqual([event]);
  });
});

describe('wideLogger — operatorTx (level depends on success)', () => {
  const baseEvent = {
    txId: 'tx-1',
    action: 'createDuel' as const,
    nonce: 42,
    durationMs: 3000,
    success: true,
  };

  it('WL.3a — success=true emits at info and not at error', () => {
    wideLogger.operatorTx({ ...baseEvent, success: true, hash: '0xtx' });

    expect(capture.fields('info', 'wide:operator:tx')).toEqual([
      expect.objectContaining({ txId: 'tx-1', success: true, hash: '0xtx' }),
    ]);
    expect(capture.at('error', 'wide:operator:tx')).toHaveLength(0);
  });

  it('WL.3b — success=false emits at error and not at info', () => {
    wideLogger.operatorTx({ ...baseEvent, success: false, error: 'gas estimation failed' });

    expect(capture.fields('error', 'wide:operator:tx')).toEqual([
      expect.objectContaining({ txId: 'tx-1', success: false, error: 'gas estimation failed' }),
    ]);
    expect(capture.at('info', 'wide:operator:tx')).toHaveLength(0);
  });
});

describe('wideLogger — rpcCall (level depends on success)', () => {
  const baseEvent = {
    method: 'eth_call',
    durationMs: 80,
    success: true,
    retries: 0,
    circuitState: 'closed',
  };

  it('WL.4a — success=true emits at debug and not at warn', () => {
    wideLogger.rpcCall({ ...baseEvent, success: true });

    expect(capture.fields('debug', 'wide:rpc:call')).toEqual([
      expect.objectContaining({ method: 'eth_call', success: true }),
    ]);
    expect(capture.at('warn', 'wide:rpc:call')).toHaveLength(0);
  });

  it('WL.4b — success=false emits at warn and not at debug', () => {
    wideLogger.rpcCall({ ...baseEvent, success: false, retries: 3, error: 'rate-limited' });

    expect(capture.fields('warn', 'wide:rpc:call')).toEqual([
      expect.objectContaining({
        method: 'eth_call',
        success: false,
        retries: 3,
        error: 'rate-limited',
      }),
    ]);
    expect(capture.at('debug', 'wide:rpc:call')).toHaveLength(0);
  });
});

describe('wideLogger — balanceChanged', () => {
  it('WL.5 — emits one info event with action "wide:balance:changed" and the full payload', () => {
    const event = {
      address: '0xa' as `0x${string}`,
      type: 'deposit' as const,
      amount: '5000000',
      txHash: '0xdeposit',
    };
    wideLogger.balanceChanged(event);

    expect(capture.fields('info', 'wide:balance:changed')).toEqual([event]);
  });
});
