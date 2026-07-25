/** wide-logger.ts — canonical wide-event logger. Each helper proxies a typed
 *  event to logger.{info,error,warn,debug} with `wide:<domain>:<verb>` action
 *  + the event payload serialized as Record. Tests verifican action + payload
 *  exacto + nivel correcto en branches condicionales (operatorTx success vs
 *  fail, rpcCall success vs fail). */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { loggerMock } = vi.hoisted(() => ({
  loggerMock: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../logger.js', () => ({ logger: loggerMock }));

// eslint-disable-next-line import/order
import { wideLogger } from './wide-logger.js';

beforeEach(() => {
  loggerMock.info.mockReset();
  loggerMock.warn.mockReset();
  loggerMock.error.mockReset();
  loggerMock.debug.mockReset();
});

describe('wideLogger — duelResolved', () => {
  it('WL.1 — proxies event to logger.info with action "wide:duel:resolved"', () => {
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
    expect(loggerMock.info).toHaveBeenCalledWith('wide:duel:resolved', event);
  });
});

describe('wideLogger — matchCreated', () => {
  it('WL.2 — proxies event to logger.info with action "wide:match:created"', () => {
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
    expect(loggerMock.info).toHaveBeenCalledWith('wide:match:created', event);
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

  it('WL.3a — success=true → logger.info', () => {
    wideLogger.operatorTx({ ...baseEvent, success: true, hash: '0xtx' });
    expect(loggerMock.info).toHaveBeenCalledWith(
      'wide:operator:tx',
      expect.objectContaining({
        txId: 'tx-1',
        success: true,
        hash: '0xtx',
      }),
    );
    expect(loggerMock.error).not.toHaveBeenCalled();
  });

  it('WL.3b — success=false → logger.error', () => {
    wideLogger.operatorTx({ ...baseEvent, success: false, error: 'gas estimation failed' });
    expect(loggerMock.error).toHaveBeenCalledWith(
      'wide:operator:tx',
      expect.objectContaining({
        txId: 'tx-1',
        success: false,
        error: 'gas estimation failed',
      }),
    );
    expect(loggerMock.info).not.toHaveBeenCalled();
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

  it('WL.4a — success=true → logger.debug', () => {
    wideLogger.rpcCall({ ...baseEvent, success: true });
    expect(loggerMock.debug).toHaveBeenCalledWith(
      'wide:rpc:call',
      expect.objectContaining({
        method: 'eth_call',
        success: true,
      }),
    );
    expect(loggerMock.warn).not.toHaveBeenCalled();
  });

  it('WL.4b — success=false → logger.warn', () => {
    wideLogger.rpcCall({ ...baseEvent, success: false, retries: 3, error: 'rate-limited' });
    expect(loggerMock.warn).toHaveBeenCalledWith(
      'wide:rpc:call',
      expect.objectContaining({
        method: 'eth_call',
        success: false,
        retries: 3,
        error: 'rate-limited',
      }),
    );
    expect(loggerMock.debug).not.toHaveBeenCalled();
  });
});

describe('wideLogger — balanceChanged', () => {
  it('WL.5 — proxies event to logger.info with action "wide:balance:changed"', () => {
    const event = {
      address: '0xa' as `0x${string}`,
      type: 'deposit' as const,
      amount: '5000000',
      txHash: '0xdeposit',
    };
    wideLogger.balanceChanged(event);
    expect(loggerMock.info).toHaveBeenCalledWith('wide:balance:changed', event);
  });
});
