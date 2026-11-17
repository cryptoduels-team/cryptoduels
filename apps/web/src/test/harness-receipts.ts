/**
 * Transaction receipts encoded from the real ABI fragments.
 *
 * Extracted from wagmi-harness.tsx to stay under the 400-line cap (GGA F3-G7).
 * Encoding them with viem rather than hand-writing topics is the point: a change
 * to the event shape makes the migrated tests fail, which is what a test is for.
 */
import {
  VAULT_DUEL_CREATED_FRAGMENT,
  VAULT_QUEUE_ENTERED_EVENT_FRAGMENT,
} from '@cryptoduels/shared/constants/vault-abi';
import { encodeAbiParameters, encodeEventTopics, type Hex } from 'viem';
import { HARNESS_ADDRESS, HARNESS_TX_HASH } from './harness-constants';

/**
 * A receipt as the WIRE carries it, not as viem formats it. These objects are
 * scripted `eth_getTransactionReceipt` answers, so a real node's shape is what
 * counts: quantities as hex and status as 0x1/0x0. Building them with viem's
 * formatted `TransactionReceipt` type put 'success' on the wire, and viem's
 * formatter maps that to undefined — a hook that checks the status saw every
 * receipt as reverted. Found when the recover button checked what the queue
 * machine never had.
 */
export interface RpcReceipt {
  readonly blockHash: `0x${string}`;
  readonly blockNumber: bigint;
  readonly contractAddress: null;
  readonly cumulativeGasUsed: bigint;
  readonly effectiveGasPrice: bigint;
  readonly from: `0x${string}`;
  readonly gasUsed: bigint;
  readonly logs: readonly unknown[];
  readonly logsBloom: `0x${string}`;
  /** 0x1 = success, 0x0 = reverted — the wire shape, hex exactly as a node sends it. */
  readonly status: '0x1' | '0x0';
  readonly to: `0x${string}` | null;
  readonly transactionHash: `0x${string}`;
  readonly transactionIndex: number;
  readonly type: 'eip1559';
}

/**
 * A `DuelCreated` receipt encoded from the queue ABI fragment.
 *
 * Encoding it with viem rather than hand-writing topics is the point: a change to
 * the event shape makes the migrated tests fail, which is what a test is for.
 */
export function receiptWithDuelCreated(args: {
  duelId: bigint;
  player1: `0x${string}`;
  player2: `0x${string}`;
  to: `0x${string}`;
  gameType?: number;
  tier?: number;
  amount?: bigint;
}): RpcReceipt {
  const gameType = args.gameType ?? 0;
  const tier = args.tier ?? 1;
  const amount = args.amount ?? 1_000_000n;

  const topics = encodeEventTopics({
    abi: [VAULT_DUEL_CREATED_FRAGMENT],
    eventName: 'DuelCreated',
    args: { duelId: args.duelId, player1: args.player1, player2: args.player2 },
  });

  return {
    blockHash: `0x${'11'.repeat(32)}`,
    blockNumber: 100n,
    contractAddress: null,
    cumulativeGasUsed: 80_000n,
    effectiveGasPrice: 20_000_000_000n,
    from: args.player1,
    gasUsed: 80_000n,
    logs: [
      {
        address: args.to,
        blockHash: `0x${'11'.repeat(32)}`,
        blockNumber: 100n,
        data: encodeAbiParameters(
          [{ type: 'uint8' }, { type: 'uint8' }, { type: 'uint256' }],
          [gameType, tier, amount],
        ),
        logIndex: 0,
        removed: false,
        topics: topics as unknown as [Hex, ...Hex[]],
        transactionHash: HARNESS_TX_HASH,
        transactionIndex: 0,
      },
    ],
    logsBloom: `0x${'00'.repeat(256)}`,
    status: '0x1',
    to: args.to,
    transactionHash: HARNESS_TX_HASH,
    transactionIndex: 0,
    type: 'eip1559',
  };
}

/** A receipt for a queue write (enter/leave/renew) that emitted nothing. */
export function receiptWithoutEvents(to: `0x${string}`, status: '0x1' | '0x0' = '0x1'): RpcReceipt {
  return {
    blockHash: `0x${'11'.repeat(32)}`,
    blockNumber: 100n,
    contractAddress: null,
    cumulativeGasUsed: 21_000n,
    effectiveGasPrice: 20_000_000_000n,
    from: HARNESS_ADDRESS,
    gasUsed: 21_000n,
    logs: [],
    logsBloom: `0x${'00'.repeat(256)}`,
    status,
    to,
    transactionHash: HARNESS_TX_HASH,
    transactionIndex: 0,
    type: 'eip1559',
  };
}

/** A receipt for a `QueueEntered` event. */
export function receiptWithQueueEntered(
  player: `0x${string}`,
  gameType: number,
  tierId: number,
  _amount: bigint,
  _expiresAt: bigint,
): RpcReceipt {
  const topics = encodeEventTopics({
    abi: [VAULT_QUEUE_ENTERED_EVENT_FRAGMENT],
    eventName: 'QueueEntered',
    args: { player, gameType, tierId },
  });

  return {
    blockHash: `0x${'11'.repeat(32)}`,
    blockNumber: 100n,
    contractAddress: null,
    cumulativeGasUsed: 210_000n,
    effectiveGasPrice: 20_000_000_000n,
    from: player,
    gasUsed: 210_000n,
    logs: [
      {
        address: '0xc36fb6069f7104447553415d73b25eb9ffde3cac' as `0x${string}`,
        blockHash: `0x${'11'.repeat(32)}`,
        blockNumber: 100n,
        data: '0x',
        logIndex: 0,
        removed: false,
        topics: topics as unknown as [Hex, ...Hex[]],
        transactionHash: HARNESS_TX_HASH,
        transactionIndex: 0,
      },
    ],
    logsBloom: `0x${'00'.repeat(256)}`,
    status: '0x1',
    to: '0xc36fb6069f7104447553415d73b25eb9ffde3cac' as `0x${string}`,
    transactionHash: HARNESS_TX_HASH,
    transactionIndex: 0,
    type: 'eip1559',
  };
}
