/**
 * warnOnStuckRefunds — decode path coverage (R2 finding: the RefundStuck
 * observability was dead code under test; a decode bug would surface nothing).
 * The logger module is mocked so assertions run on the emitted signal itself.
 */

import {
  encodeAbiParameters,
  encodeEventTopics,
  getAddress,
  parseAbi,
  type TransactionReceipt,
  toHex,
} from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { warnOnRandomnessFailed, warnOnStuckRefunds } from './vrf-fulfill-observability.js';

const REFUND_STUCK_ABI = parseAbi([
  'event RefundStuck(bytes32 indexed reqHash, address indexed refundAddr, uint256 fee)',
]);

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: vi.fn(),
  },
}));

const { logger } = (await import('../logger.js')) as typeof import('../logger.js');

const FULFILL_HASH = `0x${'aa'.repeat(32)}` as `0x${string}`;
const REQ_HASH = `0x${'bb'.repeat(32)}` as `0x${string}`;
const REFUND_ADDR = '0x00000000000000000000000000000000000000d4' as const;
const FEE = 10_000_000_000_000_000n; // 0.01 RON

/** Synthetic receipt log matching the real TestnetVRFCoordinator.RefundStuck shape. */
function refundStuckLog(): TransactionReceipt['logs'] {
  const topics = encodeEventTopics({
    abi: REFUND_STUCK_ABI,
    eventName: 'RefundStuck',
    args: { reqHash: REQ_HASH, refundAddr: REFUND_ADDR },
  });
  const data = encodeAbiParameters([{ type: 'uint256' }], [FEE]);
  return [
    {
      address: '0x00000000000000000000000000000000000000c3',
      topics: topics as [`0x${string}`, ...`0x${string}`[]],
      data,
      blockNumber: 1n,
      blockHash: `0x${'cc'.repeat(32)}`,
      transactionHash: FULFILL_HASH,
      transactionIndex: 0,
      logIndex: 0,
      removed: false,
    },
  ];
}

function receiptWith(logs: TransactionReceipt['logs']): TransactionReceipt {
  return {
    logs,
  } as unknown as TransactionReceipt;
}

describe('warnOnStuckRefunds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('O.1 — decoded RefundStuck emits the operator warn with reqHash/refundAddr/fee', () => {
    warnOnStuckRefunds(FULFILL_HASH, receiptWith(refundStuckLog()));

    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      'vrf:fulfill_refund_stuck',
      expect.objectContaining({
        action: 'vrf_fulfill',
        txHash: FULFILL_HASH,
        reqHash: REQ_HASH,
        refundAddr: getAddress(REFUND_ADDR),
        fee: FEE.toString(),
      }),
    );
  });

  it('O.2 — clean receipt emits nothing', () => {
    warnOnStuckRefunds(FULFILL_HASH, receiptWith([]));
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('O.3 — undecodable receipt leaves a decode-failure signal instead of silence', () => {
    // A receipt without logs (viem edge/mocked shape) must not pass silently:
    // if RefundStuck events exist but cannot be decoded, nobody sees the dust.
    warnOnStuckRefunds(FULFILL_HASH, { logs: undefined } as unknown as TransactionReceipt);

    expect(logger.warn).toHaveBeenCalledWith(
      'vrf:fulfill_refund_decode_failed',
      expect.objectContaining({ action: 'vrf_fulfill', txHash: FULFILL_HASH }),
    );
  });

  it('O.4 — corrupt log entries are skipped silently by viem without crashing', () => {
    // viem skips undecodable individual logs (documented behavior) — the helper
    // must not throw and must not emit a false decode-failure.
    const broken = refundStuckLog().map((log) => ({ ...log, data: toHex(new Uint8Array(1)) }));
    expect(() => warnOnStuckRefunds(FULFILL_HASH, receiptWith(broken))).not.toThrow();
    expect(logger.warn).not.toHaveBeenCalled();
  });
});

// ─── RandomnessFailed observability ─────────────────────────────────────

const RANDOMNESS_FAILED_ABI = parseAbi([
  'event RandomnessFailed(bytes32 indexed reqHash, address indexed consumer)',
]);

const CONSUMER_ADDR = '0x00000000000000000000000000000000000000e5' as const;

/** Synthetic receipt log matching RandomnessFailed event shape. */
function randomnessFailedLog(): TransactionReceipt['logs'] {
  const topics = encodeEventTopics({
    abi: RANDOMNESS_FAILED_ABI,
    eventName: 'RandomnessFailed',
    args: { reqHash: REQ_HASH, consumer: getAddress(CONSUMER_ADDR) },
  });
  return [
    {
      address: '0x00000000000000000000000000000000000000c3',
      topics: topics as [`0x${string}`, ...`0x${string}`[]],
      data: '0x',
      blockNumber: 1n,
      blockHash: `0x${'cc'.repeat(32)}`,
      transactionHash: FULFILL_HASH,
      transactionIndex: 0,
      logIndex: 0,
      removed: false,
    },
  ];
}

describe('warnOnRandomnessFailed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('O.5 — RandomnessFailed log → error emitted with reqHash and consumer', () => {
    warnOnRandomnessFailed(FULFILL_HASH, receiptWith(randomnessFailedLog()));

    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      'vrf:fulfill_randomness_failed',
      expect.objectContaining({
        action: 'vrf_fulfill',
        txHash: FULFILL_HASH,
        reqHash: REQ_HASH,
        consumer: getAddress(CONSUMER_ADDR),
      }),
    );
  });

  it('O.6 — no RandomnessFailed event → no error emitted', () => {
    warnOnRandomnessFailed(FULFILL_HASH, receiptWith([]));
    expect(logger.error).not.toHaveBeenCalled();
  });
});
