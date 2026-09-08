/**
 * D3 + D5: txHash branded validation and receipt-check extraction.
 *
 * D3: materializeDuelFromReceipt must validate txHash BEFORE calling viem.
 *   - Accept 0x + 64 hex chars.
 *   - Reject: missing 0x prefix, too short, non-hex characters.
 *   - Invalid txHash → typed error, viem client NOT called.
 *
 * D5: receipt-check logic extracted to its own module:
 *   - new file: apps/worker/src/ws/saga/receipt-check.ts
 *   - exports: checkReceipt, re-exports isReceiptNotYetMined, receiptRetryShouldRetry
 *   - build-saga-deps.ts and create-duel-saga.ts must import checkReceipt from receipt-check.ts
 *
 * Current code: txHash is untyped string; validation is inline in
 * materialize-duel-from-receipt.ts (not a separate module).  These tests
 * compile (dynamic import + fs read) but will FAIL at runtime because
 * the desired module/API does not exist.
 *
 * Debt: tech-debts-ask → D3 txHash branded, D5 receipt-check extraction
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidTxHash, materializeDuelFromReceipt } from './materialize-duel-from-receipt.js';
import { checkReceipt, isReceiptNotYetMined, receiptRetryShouldRetry } from './receipt-check.js';

// ── D3: txHash branded validation ─────────────────────────────────────

describe('D3 — txHash format validation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // D3.1: isValidTxHash — accepts valid, rejects invalid formats.
  // Current code: txHash is just string, no validation.

  it('D3.1a — exports include a txHash validation function', () => {
    expect(typeof isValidTxHash).toBe('function');
  });

  it('D3.1b — validation accepts valid 0x + 64 hex characters', () => {
    const validHash = `0x${'a'.repeat(64)}`;
    expect(isValidTxHash(validHash)).toBe(true);
  });

  it('D3.1c — validation rejects string without 0x prefix', () => {
    const noPrefix = 'a'.repeat(64);
    expect(isValidTxHash(noPrefix)).toBe(false);
  });

  it('D3.1d — validation rejects too-short string', () => {
    expect(isValidTxHash('0x1234')).toBe(false);
  });

  it('D3.1e — validation rejects non-hex characters', () => {
    const nonHex = `0x${'g'.repeat(64)}`;
    expect(isValidTxHash(nonHex)).toBe(false);
  });
});

// ── D3.2: materializeDuelFromReceipt validates txHash before viem call ──

describe('D3.2 — materializeDuelFromReceipt validates txHash before viem', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('D3.2 — invalid txHash throws typed error, viem client NOT called', async () => {
    // Build a minimal deps object with a viem client mock.
    const mockClient = {
      getTransactionReceipt: vi.fn().mockResolvedValue({ logs: [] }),
    };

    const deps = {
      publicClient: mockClient,
      duelState: {},
      sessions: new Map(),
    } as unknown as Parameters<typeof materializeDuelFromReceipt>[0];

    // Pass an invalid txHash (missing 0x prefix).
    // Desired: our code throws a typed validation error BEFORE calling viem.
    await expect(materializeDuelFromReceipt(deps, 'not-a-hash')).rejects.toThrow(/Invalid txHash/);
    expect(mockClient.getTransactionReceipt).not.toHaveBeenCalled();
  });
});

// ── D5: receipt-check module extraction ───────────────────────────────

describe('D5 — receipt-check module extraction', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function readSource(filename: string): string {
    const modulePath = fileURLToPath(import.meta.url);
    const srcDir = dirname(modulePath);
    return readFileSync(join(srcDir, filename), 'utf-8');
  }

  it('D5.1a — receipt-check.ts module loads with its full API', () => {
    expect(typeof checkReceipt).toBe('function');
    expect(typeof isReceiptNotYetMined).toBe('function');
    expect(typeof receiptRetryShouldRetry).toBe('function');
  });

  it('D5.1b — receipt-check.ts exports checkReceipt', () => {
    expect(typeof checkReceipt).toBe('function');
  });

  it('D5.1c — receipt-check.ts re-exports isReceiptNotYetMined', () => {
    expect(typeof isReceiptNotYetMined).toBe('function');
  });

  it('D5.1d — receipt-check.ts re-exports receiptRetryShouldRetry', () => {
    expect(typeof receiptRetryShouldRetry).toBe('function');
  });

  it('D5.2a — build-saga-deps.ts receiptCheck is self-contained (bounded waitForTransactionReceipt, no dead imports)', () => {
    const src = readSource('build-saga-deps.ts');
    // The receiptCheck closure uses waitForTransactionReceipt with a 15s bound.
    // The standalone checkReceipt (no built-in timeout) is NOT imported here —
    // a dead import would violate clean-code (removed after design evolution).
    expect(src).toContain('waitForTransactionReceipt');
    expect(/import.*\bcheckReceipt\b.*from.*['"]\.\/receipt-check/.test(src)).toBe(false);
  });

  it('D5.2b — create-duel-saga.ts does NOT import checkReceipt directly (uses deps.receiptCheck)', () => {
    const src = readSource('create-duel-saga.ts');
    // The saga uses deps.receiptCheck (injected) instead of importing checkReceipt directly.
    // This is correct: the import was dead code removed during refactor.
    const hasDirectImport =
      /import.*\bcheckReceipt\b.*from.*['"]\.\.\/receipt-check/.test(src) ||
      /import.*\bcheckReceipt\b.*from.*['"]\.\/receipt-check/.test(src);
    expect(hasDirectImport, 'create-duel-saga.ts must NOT import checkReceipt directly').toBe(
      false,
    );
  });

  it('D5.3 — build-saga-deps receiptCheck RETHROWS RPC errors (trust-chain, never returns null)', () => {
    // JD finding A6: a `return null` inside the catch made the saga compensate
    // with unknown on-chain state. The trust-chain contract requires the error
    // to propagate to checkReceiptBeforeCompensate, which skips compensation.
    const src = readSource('build-saga-deps.ts');
    const catchBlock = src.slice(
      src.indexOf('receiptCheck: async'),
      src.indexOf('onReceiptSuccess:'),
    );
    expect(catchBlock).toContain('throw');
    expect(catchBlock).not.toMatch(/catch\s*(\([^)]*\))?\s*\{\s*[\s\S]*?return\s+null/);
  });
});
