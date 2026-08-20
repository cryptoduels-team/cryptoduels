/**
 * Mock of viem's PublicClient for BDD/event-listener tests.
 *
 * Supports pre-configured logs by block range, block numbers,
 * and transaction receipts. Used by the BDD infrastructure to
 * simulate on-chain event feeds without a real RPC.
 */

import type { Log, PublicClient } from 'viem';

/** Minimal log entry shape for config-only setup. */
export interface MockLogEntry {
  address: `0x${string}`;
  blockNumber: bigint;
  transactionHash: `0x${string}`;
  logIndex: number;
  data: `0x${string}`;
  topics: `0x${string}`[];
  removed?: boolean;
}

/** Internal log with defaults filled in. */
type FullLog = Log;

/** Receipt status returned by getTransactionReceipt. */
type ReceiptStatus = '0x0' | '0x1';

/**
 * Builder-style mock PublicClient for EventListener and reorg BDD scenarios.
 *
 * Usage:
 *   const mock = new MockPublicClient();
 *   mock.setBlockNumber(1000n);
 *   mock.setLogs(990n, 1000n, [log1, log2]);
 *   mock.setReceipt(txHash, '0x1');
 *   const client = mock.getPublicClient();
 *   // pass `client` to EventListener constructor
 */
export class MockPublicClient {
  private blockNumber_: bigint = 0n;
  private logsByRange: Array<{ fromBlock: bigint; toBlock: bigint; logs: Log[] }> = [];
  private receipts: Map<`0x${string}`, ReceiptStatus> = new Map();

  // ── Setters ─────────────────────────────────────────────────────

  /** Configure block logs to be returned by getContractEvents within [fromBlock, toBlock]. */
  setLogs(fromBlock: bigint, toBlock: bigint, logs: MockLogEntry[]): void {
    // Merge into existing ranges (dedup by block span)
    const existing = this.logsByRange.findIndex(
      (r) => r.fromBlock === fromBlock && r.toBlock === toBlock,
    );
    if (existing >= 0) {
      this.logsByRange[existing] = { fromBlock, toBlock, logs: toFullLogs(logs) };
    } else {
      this.logsByRange.push({ fromBlock, toBlock, logs: toFullLogs(logs) });
    }
  }

  /** Clear all configured logs for a block range. */
  clearLogs(fromBlock: bigint, toBlock: bigint): void {
    this.logsByRange = this.logsByRange.filter(
      (r) => !(r.fromBlock === fromBlock && r.toBlock === toBlock),
    );
  }

  /** Set the block number returned by getBlockNumber() and getBlock(). */
  setBlockNumber(n: bigint): void {
    this.blockNumber_ = n;
  }

  /** Configure a single transaction receipt status. */
  setReceipt(txHash: `0x${string}`, status: ReceiptStatus): void {
    this.receipts.set(txHash, status);
  }

  /** Configure a specific block number for getBlock({ blockTag }). */
  setBlock(blockNumber: bigint): void {
    this.blockNumber_ = blockNumber;
  }

  // ── Test helpers ────────────────────────────────────────────────

  /** Expose internal log storage for BDD assertions. */
  getLogsByRange(): Array<{ fromBlock: bigint; toBlock: bigint; logs: FullLog[] }> {
    return this.logsByRange;
  }

  // ── Bridge ──────────────────────────────────────────────────────

  /**
   * Return this mock cast as PublicClient so it can be passed to
   * EventListener, DuelCreator, EventProcessor, etc.
   */
  getPublicClient(): PublicClient {
    return {
      getContractEvents: async ({
        fromBlock,
        toBlock,
      }: {
        fromBlock?: bigint;
        toBlock?: bigint;
      }) => {
        const result: FullLog[] = [];
        for (const entry of this.logsByRange) {
          if (
            (fromBlock === undefined || entry.toBlock >= fromBlock!) &&
            (toBlock === undefined || entry.fromBlock <= toBlock!)
          ) {
            result.push(...entry.logs);
          }
        }
        return result as Log[];
      },
      getBlock: async (opts: { blockTag?: string } = {}) => {
        if (opts.blockTag === 'safe') {
          return { number: this.blockNumber_ };
        }
        return { number: this.blockNumber_ };
      },
      getTransactionReceipt: async ({ hash }: { hash: `0x${string}` }) => {
        const status = this.receipts.get(hash);
        if (status === undefined) return null;
        return {
          status: status === '0x1' ? 'success' : 'reverted',
          blockNumber: this.blockNumber_,
        };
      },
      getBlockNumber: async () => this.blockNumber_,
    } as unknown as PublicClient;
  }
}

// ── Private helpers ───────────────────────────────────────────────────

/** Convert MockLogEntry[] → Log[] with default values. */
function toFullLogs(entries: MockLogEntry[]): Log[] {
  return entries.map(
    (e) =>
      ({
        address: e.address,
        blockNumber: e.blockNumber,
        transactionHash: e.transactionHash,
        logIndex: e.logIndex,
        data: e.data,
        topics: e.topics as [],
        removed: e.removed ?? false,
        blockHash: ('0x' + '00'.repeat(32)) as `0x${string}`,
        transactionIndex: 0,
      }) as unknown as Log,
  );
}
