import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { TimeoutError, WaitForTransactionReceiptTimeoutError } from 'viem';
import { describe, expect, it } from 'vitest';
import { isReceiptWaitTimeout } from './receipt-wait';

/**
 * Mechanical guard for the receipt-wait family (enterprise review of
 * #1733+#1734: the defect surfaced in three consecutive rounds — viem's
 * waitForTransactionReceipt resolves reverted receipts AND waits forever on a
 * dropped tx unless bounded). The shared bound lives in shared/lib/receipt-wait;
 * this guard keeps every future call site honest without a reviewer remembering.
 *
 * Prose does not get remembered; a gate does.
 */

const APP_ROOT = 'src';
const EXEMPT = [join('shared', 'lib', 'receipt-wait.ts')] as const;

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\./.test(entry)) yield full;
  }
}

function toPosix(p: string): string {
  return p.split('\\').join('/');
}

describe('receipt-wait guard — every waitForTransactionReceipt is bounded', () => {
  it('no app call site waits for a receipt without a timeout', () => {
    const offenders: string[] = [];
    for (const file of walk(APP_ROOT)) {
      const rel = toPosix(file);
      if (EXEMPT.some((e) => rel.endsWith(toPosix(e)))) continue;
      const src = readFileSync(file, 'utf8');
      const calls = src.match(/waitForTransactionReceipt\(\{[\s\S]*?\}\)/g) ?? [];
      for (const call of calls) {
        if (!/timeout\s*:/.test(call)) offenders.push(`${rel}: ${call.slice(0, 60)}…`);
      }
    }
    expect(
      offenders,
      `unbounded receipt waits (use RECEIPT_WAIT_TIMEOUT_MS):\n${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('matches viem\u2019s real receipt-wait timeout class, not a fabricated name', () => {
    // Permanence guard: the predicate must recognize viem\u2019s actual rejection
    // (name 'WaitForTransactionReceiptTimeoutError'). A silent rename in a viem
    // bump would otherwise disable the timeout routing in deposit/withdraw flows
    // and fall back to the generic error path.
    const err = new WaitForTransactionReceiptTimeoutError({
      hash: `0x${'ab'.repeat(32)}`,
    });
    expect(err.name).toBe('WaitForTransactionReceiptTimeoutError');
    expect(isReceiptWaitTimeout(err)).toBe(true);
  });

  it('matches viem’s transport TimeoutError (RPC stall during the wait)', () => {
    // The receipt poll propagates the transport’s own TimeoutError (default
    // 10 s) when the RPC stalls mid-wait — the tx may have mined, so it is
    // the same “unverified” outcome as the timer timeout (JD round 2).
    const err = new TimeoutError({ body: {}, url: 'https://rpc' });
    expect(err.name).toBe('TimeoutError');
    expect(isReceiptWaitTimeout(err)).toBe(true);
  });
});
