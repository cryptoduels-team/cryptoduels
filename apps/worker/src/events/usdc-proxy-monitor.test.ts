/**
 * USDC proxy monitor — TDD for log processing and event decoding.
 *
 * Tests processUsdcProxyLogs:
 * 1. Upgraded event → structured log + onUpgraded callback
 * 2. Paused event → structured log + onPaused callback
 * 3. Decoding failure → skip log, continue processing
 * 4. Mixed batch → all events processed correctly
 * 5. Empty batch → no side effects
 * 6. Optional handlers → no error when handler undefined
 * 7. Custom implementation address → callback receives correct address
 * 8. Circuit pattern — decode failures never crash processor
 */

import type { Log } from 'viem';
import {
  decodeEventLog,
  encodeAbiParameters,
  encodeEventTopics,
  parseAbi,
} from 'viem';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { processUsdcProxyLogs, type UsdcProxyHandlers } from './usdc-proxy-monitor.js';

// ── Constants ──────────────────────────────────────────────────────────

const IMPLEMENTATION = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const BLACKLISTED_ACCOUNT = '0x2222222222222222222222222222222222222222' as `0x${string}`;
const BLOCK_NUMBER = 12345n;

// ── Log helpers — real viem encoding ──────────────────────────────────

const USDC_PROXY_ABI = parseAbi([
  'event Upgraded(address implementation)',
  'event Pause()',
  'event Unpause()',
  'event Blacklisted(address indexed account)',
]);

const USDC_ADDR = '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77' as `0x${string}`;

function makeUpgradedLog(
  blockNumber: bigint = BLOCK_NUMBER,
  impl: `0x${string}` = IMPLEMENTATION,
): Log {
  const topics = encodeEventTopics({
    abi: USDC_PROXY_ABI,
    eventName: 'Upgraded',
    args: { implementation: impl },
  });
  const data = encodeAbiParameters([{ type: 'address' }], [impl]);
  return {
    address: USDC_ADDR,
    blockNumber,
    data,
    logIndex: 0,
    topics: topics as [`0x${string}`, ...`0x${string}`[]],
    transactionHash: '0xaa'.padStart(66, 'a') as `0x${string}`,
    transactionIndex: 0,
    blockHash: '0xbb'.padStart(66, 'b') as `0x${string}`,
    removed: false,
  };
}

function makePauseLog(blockNumber: bigint = BLOCK_NUMBER): Log {
  const topics = encodeEventTopics({
    abi: USDC_PROXY_ABI,
    eventName: 'Pause',
    args: undefined,
  });
  return {
    address: USDC_ADDR,
    blockNumber,
    data: '0x',
    logIndex: 1,
    topics: topics as [`0x${string}`],
    transactionHash: '0xcc'.padStart(66, 'c') as `0x${string}`,
    transactionIndex: 0,
    blockHash: '0xdd'.padStart(66, 'd') as `0x${string}`,
    removed: false,
  };
}

function makeUnpauseLog(blockNumber: bigint = BLOCK_NUMBER): Log {
  const topics = encodeEventTopics({
    abi: USDC_PROXY_ABI,
    eventName: 'Unpause',
    args: undefined,
  });
  return {
    address: USDC_ADDR,
    blockNumber,
    data: '0x',
    logIndex: 2,
    topics: topics as [`0x${string}`],
    transactionHash: '0xee'.padStart(66, 'e') as `0x${string}`,
    transactionIndex: 0,
    blockHash: '0xff'.padStart(66, 'f') as `0x${string}`,
    removed: false,
  };
}

function makeBlacklistedLog(
  blockNumber: bigint = BLOCK_NUMBER,
  account: `0x${string}` = BLACKLISTED_ACCOUNT,
): Log {
  const topics = encodeEventTopics({
    abi: USDC_PROXY_ABI,
    eventName: 'Blacklisted',
    args: { account },
  });
  const data = encodeAbiParameters([{ type: 'address' }], [account]);
  return {
    address: USDC_ADDR,
    blockNumber,
    data,
    logIndex: 3,
    topics: topics as [`0x${string}`, ...`0x${string}`[]],
    transactionHash: '0x11'.padStart(66, '1') as `0x${string}`,
    transactionIndex: 0,
    blockHash: '0x22'.padStart(66, '2') as `0x${string}`,
    removed: false,
  };
}

function makeInvalidLog(): Log {
  return {
    address: USDC_ADDR,
    blockNumber: BLOCK_NUMBER,
    data: '0xDEADBEEF',
    logIndex: 4,
    topics: ['0x0000000000000000000000000000000000000000000000000000000000000000'] as [
      `0x${string}`,
    ],
    transactionHash: '0x33'.padStart(66, '3') as `0x${string}`,
    transactionIndex: 0,
    blockHash: '0x44'.padStart(66, '4') as `0x${string}`,
    removed: false,
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('USDC proxy monitor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('detects Upgraded event → structured log + onUpgraded callback', () => {
    const onUpgraded = vi.fn();
    const handlers: UsdcProxyHandlers = { onUpgraded };
    const log = makeUpgradedLog();

    processUsdcProxyLogs([log], handlers);

    expect(onUpgraded).toHaveBeenCalledWith(IMPLEMENTATION);
  });

  it('detects Paused event → structured log + onPaused callback', () => {
    const onPaused = vi.fn();
    const handlers: UsdcProxyHandlers = { onPaused };
    const log = makePauseLog();

    processUsdcProxyLogs([log], handlers);

    expect(onPaused).toHaveBeenCalledTimes(1);
  });

  it('detects Unpause event → structured log + onUnpaused callback', () => {
    const onUnpaused = vi.fn();
    const handlers: UsdcProxyHandlers = { onUnpaused };
    const log = makeUnpauseLog();

    processUsdcProxyLogs([log], handlers);

    expect(onUnpaused).toHaveBeenCalledTimes(1);
  });

  it('detects Blacklisted event → structured log + onBlacklisted callback', () => {
    const onBlacklisted = vi.fn();
    const handlers: UsdcProxyHandlers = { onBlacklisted };
    const log = makeBlacklistedLog();

    processUsdcProxyLogs([log], handlers);

    expect(onBlacklisted).toHaveBeenCalledWith(BLACKLISTED_ACCOUNT);
  });

  it('decode failure → skip log, continue processing others', () => {
    const onUpgraded = vi.fn();
    const onPaused = vi.fn();
    const handlers: UsdcProxyHandlers = { onUpgraded, onPaused };
    const validLog = makeUpgradedLog();
    const invalidLog = makeInvalidLog();

    // Invalid log should NOT prevent valid log from being processed
    processUsdcProxyLogs([invalidLog, validLog], handlers);

    expect(onUpgraded).toHaveBeenCalledWith(IMPLEMENTATION);
    expect(onPaused).not.toHaveBeenCalled();
  });

  it('mixed batch → all events processed correctly', () => {
    const onUpgraded = vi.fn();
    const onPaused = vi.fn();
    const onBlacklisted = vi.fn();
    const handlers: UsdcProxyHandlers = { onUpgraded, onPaused, onBlacklisted };

    const logs = [makeUpgradedLog(100n), makePauseLog(101n), makeBlacklistedLog(102n)];

    processUsdcProxyLogs(logs, handlers);

    expect(onUpgraded).toHaveBeenCalledWith(IMPLEMENTATION);
    expect(onPaused).toHaveBeenCalledTimes(1);
    expect(onBlacklisted).toHaveBeenCalledWith(BLACKLISTED_ACCOUNT);
  });

  it('empty batch → no side effects', () => {
    const onUpgraded = vi.fn();
    const handlers: UsdcProxyHandlers = { onUpgraded };

    processUsdcProxyLogs([], handlers);

    expect(onUpgraded).not.toHaveBeenCalled();
  });

  it('optional handlers → no error when handler is undefined', () => {
    const handlers: UsdcProxyHandlers = {
      onUpgraded: vi.fn(),
    };

    expect(() => {
      processUsdcProxyLogs(
        [makeUpgradedLog(), makePauseLog(), makeBlacklistedLog()],
        handlers,
      );
    }).not.toThrow();
  });

  it('custom implementation address → callback receives correct address', () => {
    // viem's decodeEventLog returns addresses in checksummed form, so we use
    // the checksummed value as the expected callback argument.
    const customImpl =
      '0xFFfFfFffFFfffFFfFFfFFFFFffFFFffffFfFFFfF' as `0x${string}`;
    const onUpgraded = vi.fn();
    const handlers: UsdcProxyHandlers = { onUpgraded };
    const log = makeUpgradedLog(BLOCK_NUMBER, customImpl);

    processUsdcProxyLogs([log], handlers);

    expect(onUpgraded).toHaveBeenCalledWith(customImpl);
  });

  it('circuit pattern — decode failures never crash processor', () => {
    const handlers: UsdcProxyHandlers = {
      onUpgraded: vi.fn(),
      onPaused: vi.fn(),
      onBlacklisted: vi.fn(),
    };

    // Mix valid and invalid logs — should never throw
    const logs = [
      makeUpgradedLog(100n),
      makeInvalidLog(),
      makePauseLog(102n),
      makeBlacklistedLog(103n),
    ];

    expect(() => processUsdcProxyLogs(logs, handlers)).not.toThrow();
  });
});