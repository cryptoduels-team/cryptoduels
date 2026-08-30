/**
 * BDD Deposit/Withdraw Connection — TDD RED tests.
 *
 * These tests import TestableVault (which does NOT yet exist) and
 * bootBDDVaultHelper() from bdd-helpers. They MUST fail at import/
 * assertion so the developer sees a RED state before writing any
 * implementation.
 *
 * TestableVault is a TypeScript mirror of CryptoDuelsVault.sol's
 * deposit() / withdraw() logic — same errors, same events, same
 * parseUnits / formatUnits usage for USDC (6 decimals).
 *
 * @module bdd-deposit-withdraw-connection
 */

import { formatUnits, parseUnits } from 'viem';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bootBDDVaultHelper } from '../../tests/bdd-helpers.js';
import { TestableVault } from '../testable-vault.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Vault user address fixture. */
const PLAYER: `0x${string}` = '0xA11CEa11CEa11CEa11CEa11CEa11CEa11CEa11CE';

// ---------------------------------------------------------------------------
// bootBDDVaultHelper() — helper must return a factory producing a vault
// ---------------------------------------------------------------------------

describe('bootBDDVaultHelper()', () => {
  it('returns an object with an async create() method that returns a vault instance', () => {
    // bootBDDVaultHelper will throw: NotImplError — RED state
    const helper = bootBDDVaultHelper();

    // helper must expose `create` — assertion will fail because helper is a stub
    expect(typeof helper.create).toBe('function');

    // create() must return an object satisfying { deposit(amount, address), withdraw(amount, address) }
    const vault = helper.create();
    expect(typeof vault.deposit).toBe('function');
    expect(typeof vault.withdraw).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// TestableVault — deposit tests (mirror CryptoDuelsVault.sol deposit())
// ---------------------------------------------------------------------------

describe('TestableVault — deposit', () => {
  let vault: TestableVault;

  beforeEach(() => {
    // New vault always starts with zero balance for every player
    vault = new TestableVault();
  });

  // ── Test 1: deposit happy path ────────────────────────────────────

  it('deposit(20_000_000n) with sufficient USDC balance → balance increases 20_000_000, Deposited event emitted', async () => {
    // Seed player USDC balance (simulate on-chain USDC.transferFrom arriving)
    vault.seedUsdcBalance(PLAYER, 50_000_000n);

    const onDeposited = vi.fn();
    vault.onDeposit((player: `0x${string}`, amount: bigint) => {
      onDeposited(player, amount);
    });

    // Act: deposit 20_000_000n (20 USDC with 6 decimals)
    const { events } = await vault.deposit(20_000_000n, PLAYER);

    // Assert: balance
    const bal = vault.getBalance(PLAYER);
    expect(bal).toBe(20_000_000n);

    // Assert: event
    expect(onDeposited).toHaveBeenCalledWith(PLAYER, 20_000_000n);
    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('Deposited');
  });

  // ── Test 2: deposit zero amount ──────────────────────────────────

  it('deposit(0n) → throws ZeroAmount', async () => {
    await expect(vault.deposit(0n, PLAYER)).rejects.toThrow('ZeroAmount');
  });

  // ── Test 3: deposit insufficient USDC ─────────────────────────────

  it('deposit(5_000_000n) with 3_000_000n balance → throws InsufficientBalance', async () => {
    vault.seedUsdcBalance(PLAYER, 3_000_000n);

    await expect(vault.deposit(5_000_000n, PLAYER)).rejects.toThrow('InsufficientBalance');
  });

  // ── Test 4: deposit uses real parseUnits ──────────────────────────

  it('deposit(parseUnits("10", 6)) → balance == 10_000_000n', async () => {
    const amount = parseUnits('10', 6);
    vault.seedUsdcBalance(PLAYER, amount);

    const { events } = await vault.deposit(amount, PLAYER);

    const bal = vault.getBalance(PLAYER);
    expect(bal).toBe(10_000_000n);
    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('Deposited');
  });

  // ── Test 5: deposit idempotent (re-deposit adds up) ───────────────

  it('re_deposit adds to previous balance', async () => {
    vault.seedUsdcBalance(PLAYER, 50_000_000n);

    await vault.deposit(10_000_000n, PLAYER);
    await vault.deposit(5_000_000n, PLAYER);

    expect(vault.getBalance(PLAYER)).toBe(15_000_000n);
  });

  // ── Test 6: deposit with different player addresses ───────────────

  it('deposit(5_000_000n, differentAddress) does not affect PLAYER balance', async () => {
    const OTHER: `0x${string}` = '0x0000000000000000000000000000000000000000';
    vault.seedUsdcBalance(PLAYER, 100_000_000n);
    vault.seedUsdcBalance(OTHER, 50_000_000n);

    await vault.deposit(5_000_000n, OTHER);

    expect(vault.getBalance(PLAYER)).toBe(0n);
    expect(vault.getBalance(OTHER)).toBe(5_000_000n);
  });

  // ── Test 7: large deposit (Tier 6 = 100 USDC = 100_000_000) ──────

  it('deposit(100_000_000n) for Tier 6 works', async () => {
    vault.seedUsdcBalance(PLAYER, 200_000_000n);

    await vault.deposit(100_000_000n, PLAYER);

    expect(vault.getBalance(PLAYER)).toBe(100_000_000n);
  });
});

// ---------------------------------------------------------------------------
// TestableVault — withdraw tests (mirror CryptoDuelsVault.sol withdraw())
// ---------------------------------------------------------------------------

describe('TestableVault — withdraw', () => {
  let vault: TestableVault;

  beforeEach(() => {
    vault = new TestableVault();
  });

  // ── Test 4: withdraw happy path ───────────────────────────────────

  it('withdraw(15_000_000n) with 25_000_000n vault balance → balance decreases, USDC restored, Withdrawn event emitted', async () => {
    vault.seedVaultBalance(PLAYER, 25_000_000n);
    vault.seedUsdcBalance(PLAYER, 0n);

    const onWithdrawn = vi.fn();
    vault.onWithdraw((player: `0x${string}`, amount: bigint) => {
      onWithdrawn(player, amount);
    });

    const { events } = await vault.withdraw(15_000_000n, PLAYER);

    expect(vault.getBalance(PLAYER)).toBe(10_000_000n);
    // Mirror CryptoDuelsVault.sol: withdraw transfers USDC back to user
    expect(vault.getUsdcBalance(PLAYER)).toBe(15_000_000n);
    expect(onWithdrawn).toHaveBeenCalledWith(PLAYER, 15_000_000n);
    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('Withdrawn');
  });

  // ── Test 5: withdraw zero amount ──────────────────────────────────

  it('withdraw(0n) → throws ZeroAmount', async () => {
    vault.seedVaultBalance(PLAYER, 25_000_000n);
    vault.seedUsdcBalance(PLAYER, 0n);

    await expect(vault.withdraw(0n, PLAYER)).rejects.toThrow('ZeroAmount');
  });

  // ── Test 6: withdraw insufficient vault balance ───────────────────

  it('withdraw(50_000_000n) with 10_000_000n balance → throws InsufficientBalance', async () => {
    vault.seedVaultBalance(PLAYER, 10_000_000n);
    vault.seedUsdcBalance(PLAYER, 0n);

    await expect(vault.withdraw(50_000_000n, PLAYER)).rejects.toThrow('InsufficientBalance');
  });

  // ── Test 8: withdraw uses real formatUnits (string output) ────────

  it('after withdraw, formatUnits(balance, 6) returns correct decimal string', async () => {
    vault.seedVaultBalance(PLAYER, 25_000_000n);
    vault.seedUsdcBalance(PLAYER, 0n);

    await vault.withdraw(15_000_000n, PLAYER);

    const remaining = vault.getBalance(PLAYER);
    const formatted = formatUnits(remaining, 6);
    expect(formatted).toBe('10');
  });

  // ── Test 9: withdraw full balance ─────────────────────────────────

  it('withdraw(full balance) → balance becomes 0n, USDC fully restored', async () => {
    vault.seedVaultBalance(PLAYER, 25_000_000n);
    vault.seedUsdcBalance(PLAYER, 0n);

    await vault.withdraw(25_000_000n, PLAYER);

    expect(vault.getBalance(PLAYER)).toBe(0n);
    expect(vault.getUsdcBalance(PLAYER)).toBe(25_000_000n);
  });

  // ── Test 10: withdraw leaves other player untouched ───────────────

  it('withdraw(Alice) does not affect Carol balance', async () => {
    const CAROL: `0x${string}` = '0xCaROLcAROLcAROLcAROLcAROLcAROLcAROLca';

    vault.seedVaultBalance(PLAYER, 25_000_000n);
    vault.seedVaultBalance(CAROL, 30_000_000n);
    vault.seedUsdcBalance(PLAYER, 0n);
    vault.seedUsdcBalance(CAROL, 0n);

    await vault.withdraw(10_000_000n, PLAYER);

    expect(vault.getBalance(PLAYER)).toBe(15_000_000n);
    expect(vault.getBalance(CAROL)).toBe(30_000_000n);
    expect(vault.getUsdcBalance(PLAYER)).toBe(10_000_000n);
    expect(vault.getUsdcBalance(CAROL)).toBe(0n);
  });
});

// ---------------------------------------------------------------------------
// TestableVault — combined deposit + withdraw flow (ADR-0007 integration)
// ---------------------------------------------------------------------------

describe('TestableVault — deposit + withdraw integration', () => {
  let vault: TestableVault;

  beforeEach(() => {
    vault = new TestableVault();
  });

  // ── Test 11: deposit then withdraw same amount ───────────────────

  it('deposit → withdraw full → balance ends at 0n, USDC fully restored', async () => {
    vault.seedUsdcBalance(PLAYER, 100_000_000n);

    await vault.deposit(50_000_000n, PLAYER);
    expect(vault.getBalance(PLAYER)).toBe(50_000_000n);
    expect(vault.getUsdcBalance(PLAYER)).toBe(50_000_000n);

    await vault.withdraw(50_000_000n, PLAYER);
    expect(vault.getBalance(PLAYER)).toBe(0n);
    expect(vault.getUsdcBalance(PLAYER)).toBe(100_000_000n);
  });

  // ── Test 12: deposit → withdraw more than deposited → InsufficientBalance ──

  it('deposit(5M) then try withdraw(50M) → InsufficientBalance', async () => {
    vault.seedUsdcBalance(PLAYER, 100_000_000n);

    await vault.deposit(5_000_000n, PLAYER);

    await expect(vault.withdraw(50_000_000n, PLAYER)).rejects.toThrow('InsufficientBalance');
  });

  // ── Test 13: multi-player deposit + withdraw ──────────────────────

  it('2 players deposit independently, only one withdraws', async () => {
    const BOB: `0x${string}` = '0xB0bB0bB0bB0bB0bB0bB0bB0bB0bB0bB0bB0bB0bB';

    vault.seedUsdcBalance(PLAYER, 200_000_000n);
    vault.seedUsdcBalance(BOB, 200_000_000n);

    await vault.deposit(30_000_000n, PLAYER);
    await vault.deposit(70_000_000n, BOB);

    await vault.withdraw(10_000_000n, PLAYER);

    expect(vault.getBalance(PLAYER)).toBe(20_000_000n);
    expect(vault.getBalance(BOB)).toBe(70_000_000n);
    // USDC restored to PLAYER after withdraw
    expect(vault.getUsdcBalance(PLAYER)).toBe(180_000_000n);
    expect(vault.getUsdcBalance(BOB)).toBe(130_000_000n);
  });
});
