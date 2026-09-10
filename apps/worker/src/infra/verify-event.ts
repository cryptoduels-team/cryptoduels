import { err, ok, type Result } from '@cryptoduels/shared/src/types/result.js';
import { type Abi, type Hex, type Log, parseEventLogs as viemParseEventLogs } from 'viem';

/**
 * Verify that a transaction receipt contains the expected event with correct args.
 *
 * Receipt OK does not guarantee the event is correct. A tx can succeed
 * (status: 'success') but emit unexpected events or wrong args. This helper
 * parses and validates event args after receipt confirmation.
 *
 * @see .pi/skills/error-handling-patterns/SKILL.md §On-chain verification
 */

export interface VerifiedEvent {
  readonly eventName: string;
  readonly args: Record<string, unknown>;
  readonly logIndex: number;
}

export interface VerifyEventParams {
  readonly receipt: {
    readonly logs: readonly {
      readonly topics?: readonly Hex[];
      readonly data?: Hex;
      readonly address: string;
    }[];
    readonly transactionHash?: Hex;
  };
  readonly abi: Abi;
  readonly eventName: string;
  readonly expectedPlayer?: Hex;
  readonly expectedAmount?: bigint;
  readonly txLabel?: string;
}

/**
 * Normalize receipt logs to viem-compatible Log objects.
 *
 * Receipt logs from viem omit some fields (blockHash, blockNumber, etc.)
 * that parseEventLogs expects. This shim fills them in so the type checker
 * accepts the array without using `as any`.
 *
 * blockHash/blockNumber are intentionally zeroed — this is a known workaround
 * for receipt-based verification (see D3-01).
 */
function toViemLogs(
  logs: ReadonlyArray<{ topics?: readonly Hex[]; data?: Hex; address: string }>,
): Log[] {
  return logs.map(
    (log, index) =>
      ({
        address: log.address as Hex,
        topics: log.topics,
        data: log.data ?? '0x',
        blockHash: '0x0000000000000000000000000000000000000000000000000000000000000000' as Hex,
        blockNumber: 0n,
        blockTimestamp: undefined,
        logIndex: index,
        transactionHash:
          '0x0000000000000000000000000000000000000000000000000000000000000000' as Hex,
        transactionIndex: 0,
        removed: false,
      }) as Log,
  );
}

/**
 * Parse and verify event args from a transaction receipt.
 *
 * Returns Result<T, string> — ok with parsed event or err with diagnostic message.
 * The error message includes txHash for traceability.
 */
export function verifyEvent(params: VerifyEventParams): Result<VerifiedEvent> {
  const { receipt, abi, eventName, expectedPlayer, expectedAmount, txLabel } = params;
  const txRef = txLabel ?? receipt.transactionHash ?? 'unknown-tx';

  const logs = viemParseEventLogs({
    abi,
    logs: toViemLogs(receipt.logs),
    eventName,
  });

  if (logs.length === 0) {
    return err(
      `${txRef}: receipt OK but ${eventName} event missing (logs checked: ${receipt.logs.length})`,
    );
  }

  const ev = logs[0];
  const args = ev.args as Record<string, unknown>;

  // Verify player if expected
  if (expectedPlayer && args.player !== expectedPlayer) {
    return err(
      `${txRef}: ${eventName} player mismatch — expected ${expectedPlayer}, got ${args.player}`,
    );
  }

  // Verify amount if expected
  if (expectedAmount !== undefined && args.amount !== expectedAmount) {
    return err(
      `${txRef}: ${eventName} amount mismatch — expected ${expectedAmount}, got ${args.amount}`,
    );
  }

  return ok({
    eventName,
    args,
    logIndex: Number(ev.logIndex),
  });
}

/**
 * Convenience: verify event or throw with structured error.
 * Use in operator flows where aborting is the correct behavior.
 */
export function verifyEventOrThrow(params: VerifyEventParams): VerifiedEvent {
  const result = verifyEvent(params);
  if (result.status === 'success') return result.data;
  throw new Error(result.error, { cause: { txHash: params.receipt.transactionHash } });
}
