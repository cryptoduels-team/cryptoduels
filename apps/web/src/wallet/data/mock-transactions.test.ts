/**
 * mock-transactions tests — fixture shape + production-leak guard.
 *
 * The file is a mock-only fixture that calls assertMockMode at load time.
 * Tests pin: (a) the production-leak guard is invoked at module load, and
 * (b) every fixture row conforms to the Transaction type at runtime (TypeScript
 * verifies the shape at compile time; this protects against runtime drift if
 * the source file is hand-edited later with a typo'd literal that satisfies
 * the loose `string`/`'deposit' | ...` discriminator).
 */

import { describe, expect, it, vi } from 'vitest';

// Hoisted mock: vitest.config sets NEXT_PUBLIC_MOCK_MODE='true' so assertMockMode
// would normally pass-through without observable side effect. We replace it with
// a spy to assert MT.1 (the import-time call is recorded). vi.hoisted() lifts
// the spy declaration above the auto-hoisted vi.mock() factory.
const { mockAssertMockMode } = vi.hoisted(() => ({ mockAssertMockMode: vi.fn() }));

vi.mock('@/shared/lib/env', () => ({
  assertMockMode: mockAssertMockMode,
  IS_MOCK_MODE: true,
}));

import { MOCK_TRANSACTIONS } from '@/wallet/data/mock-transactions';
import type { Transaction } from '@/wallet/data/transaction-types';

const VALID_TYPES = new Set(['deposit', 'withdraw', 'win', 'loss']);
const VALID_STATUSES = new Set(['confirmed', 'pending']);
// Ethereum tx hash shape (viem-compatible, case-insensitive hex)
const TX_HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;
// Display format ONLY (2 decimals for UI). On-chain USDC uses 6 decimals (BigInt
// from useReadContract). DO NOT confuse: this fixture is rendered in the mock
// TransactionList, NOT consumed by useDepositFlow/useWithdrawFlow which use
// parseUnits(amount, USDC_DECIMALS=6) → BigInt for contract calls.
const AMOUNT_REGEX = /^\d+\.\d{2}$/;

describe('MOCK_TRANSACTIONS — module load guard', () => {
  it('MT.1 — assertMockMode is called with context "mock-transactions" at module load (regression: removing the guard would leak fixtures to prod)', () => {
    expect(mockAssertMockMode).toHaveBeenCalledWith('mock-transactions');
  });
});

describe('MOCK_TRANSACTIONS — fixture shape', () => {
  it('MT.2 — is a non-empty array', () => {
    expect(Array.isArray(MOCK_TRANSACTIONS)).toBe(true);
    expect(MOCK_TRANSACTIONS.length).toBeGreaterThan(0);
  });

  it('MT.3 — all ids are unique (no duplicate tx-N in the fixture)', () => {
    const ids = MOCK_TRANSACTIONS.map((tx: Transaction) => tx.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it('MT.4 — all txHashes are unique (no copy-paste duplicate hashes)', () => {
    const hashes = MOCK_TRANSACTIONS.map((tx: Transaction) => tx.txHash);
    const unique = new Set(hashes);
    expect(unique.size).toBe(hashes.length);
  });

  it('MT.5 — every type is one of the 4 valid discriminators', () => {
    for (const tx of MOCK_TRANSACTIONS) {
      expect(VALID_TYPES.has(tx.type)).toBe(true);
    }
  });

  it('MT.6 — every status is one of the 2 valid discriminators', () => {
    for (const tx of MOCK_TRANSACTIONS) {
      expect(VALID_STATUSES.has(tx.status)).toBe(true);
    }
  });

  it('MT.7 — every txHash matches the 0x + 64 hex regex (truncateAddress relies on this shape)', () => {
    for (const tx of MOCK_TRANSACTIONS) {
      expect(tx.txHash).toMatch(TX_HASH_REGEX);
    }
  });

  it('MT.8 — every amount matches /^\\d+\\.\\d{2}$/ (consistent USDC display format)', () => {
    for (const tx of MOCK_TRANSACTIONS) {
      expect(tx.amount).toMatch(AMOUNT_REGEX);
    }
  });

  it('MT.9 — every row has all required fields (no undefined leakage)', () => {
    for (const tx of MOCK_TRANSACTIONS) {
      expect(tx.id).toBeTruthy();
      expect(tx.description).toBeTruthy();
      expect(tx.relativeTime).toBeTruthy();
    }
  });
});
