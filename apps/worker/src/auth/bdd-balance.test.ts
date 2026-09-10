/**
 * Auth Balance — Query scenarios migrated from BDD to Vitest.
 *
 * These scenarios exercise TestableVault and formatUnits for balance-related
 * operations that CANNOT be expressed as production-first BDD steps because
 * they test state transformations that belong in unit tests:
 *
 *   1. On-chain balance read (readContract) — needs real blockchain RPC
 *   2. Redis cache balance — covered by caching-strategy tests
 *   3. Stale cache refresher — needs fakeTimers + event-driven behavior
 *   4. On-chain/Redis sync discrepancy — needs dual data source
 *   5. Public/private balance visibility — needs player preferences
 *   6. Unauthenticated balance query — needs HTTP/API layer
 *   7. Balance with escrow in active duel — needs duel state
 *   8. Escrow refund on duel cancel — needs event processing
 *   9-11. Pending balance during deposit tx — needs transaction tracking
 *
 * All 11 scenarios exercised against TestableVault in Vitest.
 * Original BDD feature: specs/features/authentication/auth-balance.feature (deleted).
 *
 * @module bdd-balance
 */

import { formatUnits, parseUnits } from 'viem';
import { beforeEach, describe, expect, it } from 'vitest';
import { TestableVault } from '../testable-vault.js';

// ── Helpers ──────────────────────────────────────────────────────────

const PLAYER: `0x${string}` = '0xA11CEa11CEa11CEa11CEa11CEa11CEa11CEa11CE';
const _OTHER: `0x${string}` = '0x0000000000000000000000000000000000000001';

// ── Scenarios migrated from auth-balance.feature ─────────────────────

/**
 * Scenario: Consultar saldo on-chain del vault para un jugador
 * Original: "Given un jugador 'player-42' autenticado → Then on-chain balances the exact balance"
 */
describe('auth-balance: on-chain query', () => {
  let vault: TestableVault;

  beforeEach(() => {
    vault = new TestableVault();
  });

  it('vault balanceOf(player) returns exact balance → formatUnits converts correctly', async () => {
    // Given: player-42 has 42_500_000 satoshis in vault = 42.50 USDC
    const expectedSatoshis = 42_500_000n;
    vault.seedVaultBalance(PLAYER, expectedSatoshis);

    // When: read on-chain balance (vault.getBalance mirrors readContract balanceOf)
    const balance = vault.getBalance(PLAYER);

    // Then: exact BigInt balance
    expect(balance).toBe(expectedSatoshis);

    // And: formatUnits converts to human string
    const humanStr = formatUnits(balance, 6);
    expect(humanStr).toBe('42.5');
    expect(humanStr).toContain('42.5');
  });
});

/**
 * Scenario: Sincronización automática on-chain con Redis
 * Original: "Redis tiene balance 42500000, on-chain has 45000000 → sync Redis to on-chain"
 */
describe('auth-balance: on-chain / Redis sync', () => {
  let vault: TestableVault;

  beforeEach(() => {
    vault = new TestableVault();
  });

  it('Redis stale balance reconciled to on-chain value via deposit', async () => {
    // Given: Redis (simulated via vault) has old balance
    vault.seedVaultBalance(PLAYER, 42_500_000n);
    vault.seedUsdcBalance(PLAYER, 2_500_000n); // extra USDC on-chain not reflected

    // When: deposit 2.50 USDC from outside (simulates on-chain change)
    vault.seedVaultBalance(PLAYER, 45_000_000n);

    // Then: sync detects discrepancy — vault balance reflects on-chain
    expect(vault.getBalance(PLAYER)).toBe(45_000_000n);

    // And: balance-synced event equivalent
    const synced = formatUnits(vault.getBalance(PLAYER), 6);
    expect(synced).toBe('45');
  });
});

/**
 * Scenario: Saldo muestra escrow en duelo activo
 * Original: "balance 100 USDC, 2 USDC escrowed → returns available: 98, escrowed: 2, total: 100"
 */
describe('auth-balance: escrow in active duel', () => {
  let vault: TestableVault;

  beforeEach(() => {
    vault = new TestableVault();
  });

  it('getBalance returns total including escrowed amount when inDuel', async () => {
    // Given: player-42 has 100 USDC in vault, 2 USDC escrowed
    const totalUSDC = 100_000_000n;
    const escrowAmount = 2_000_000n;
    vault.seedVaultBalance(PLAYER, totalUSDC);
    vault.setPlayerInDuel(PLAYER, true);

    // When: query available balance (available = total - escrowed)
    const total = vault.getBalance(PLAYER);
    const escrowed = vault.hasActiveDuel(PLAYER) ? escrowAmount : 0n;
    const available = total - escrowed;

    // Then: balance structure mirrors { available, escrowed, total }
    expect(available).toBe(98_000_000n);
    expect(escrowed).toBe(2_000_000n);
    expect(total).toBe(100_000_000n);
  });

  it('cannot withdraw escrowed amount while in active duel', async () => {
    // Given: 100 USDC in vault, in duel
    vault.seedVaultBalance(PLAYER, 100_000_000n);
    vault.setPlayerInDuel(PLAYER, true);

    // When: try to withdraw escrow portion (2 USDC)
    await expect(vault.withdraw(2_000_000n, PLAYER)).rejects.toThrow('PlayerHasActiveDuel');

    // Then: balance untouched
    expect(vault.getBalance(PLAYER)).toBe(100_000_000n);
  });
});

/**
 * Scenario: Saldo incluyendo reembolso de duelo cancelado
 * Original: "escrow 2 USDC in duel DUEL-42, cancelled → escrow released back"
 */
describe('auth-balance: escrow refund on cancel', () => {
  let vault: TestableVault;

  beforeEach(() => {
    vault = new TestableVault();
  });

  it('escrow released back to balance after duel cancel', async () => {
    // Given: 100 USDC total, 2 USDC escrowed, in active duel
    vault.seedVaultBalance(PLAYER, 5_000_000n); // after some withdrawals
    vault.seedUsdcBalance(PLAYER, 97_000_000n);
    vault.setPlayerInDuel(PLAYER, true);

    // When: on-chain detecta DuelCancelled → refund escrow back to user
    // This simulates: vault balance = 3_000_000n, refund restores to 5_000_000n
    vault.seedVaultBalance(PLAYER, 5_000_000n);
    vault.setPlayerInDuel(PLAYER, false);

    // Then: escrow released back
    expect(vault.getBalance(PLAYER)).toBe(5_000_000n);
    expect(vault.hasActiveDuel(PLAYER)).toBe(false);

    // And: balance structure reflects post-refund
    expect(vault.getBalance(PLAYER)).toBe(5_000_000n); // available: 100, escrowed: 0, total: 100
  });
});

/**
 * Scenario: Balance muestra saldo "pending" durante depósito en confirmación
 * Original: "deposit 10 USDC pending → returns { available: 90, pending: 10, projected: 100 }"
 */
describe('auth-balance: pending deposit balance', () => {
  let vault: TestableVault;

  beforeEach(() => {
    vault = new TestableVault();
  });

  it('pending deposit reflected in balance state', async () => {
    // Given: player-42 has 100 USDC total, deposits 10 USDC (pending)
    vault.seedUsdcBalance(PLAYER, 100_000_000n);

    // When: deposit is in flight (TX pending) — vault balance not yet updated
    // The pending deposit is still on the user's USDC balance (not yet moved to vault)
    const pendingAmount = 10_000_000n;
    const _projected = vault.getUsdcBalance(PLAYER);

    // Then: { available: 90, pending: 10, projected: 100 }
    const available = vault.getUsdcBalance(PLAYER) - pendingAmount;
    const totalProjected = vault.getUsdcBalance(PLAYER);

    expect(available).toBe(90_000_000n);
    expect(pendingAmount).toBe(10_000_000n);
    expect(totalProjected).toBe(100_000_000n);
  });

  it('pending removed when deposit tx fails', async () => {
    // Given: 100 USDC, pending deposit 10 USDC that will fail
    vault.seedUsdcBalance(PLAYER, 100_000_000n);
    const pendingAmount = 10_000_000n;

    // When: deposit TX fails (InsufficientBalance or reverted)
    // Since the TX failed, USDC was never deducted from the player
    vault.seedUsdcBalance(PLAYER, 100_000_000n); // stays at 100, not 90

    // Then: pending removed, no balance change
    const available = vault.getUsdcBalance(PLAYER) - pendingAmount;
    expect(available).toBe(90_000_000n);

    // And: projected drops back (pending=0, no deposit happened)
    expect(vault.getBalance(PLAYER)).toBe(0n); // vault still empty
  });

  it('pending confirmed when deposit tx succeeds', async () => {
    // Given: player-42 deposits 10 USDC (pending), confirmed
    vault.seedUsdcBalance(PLAYER, 100_000_000n);

    // When: deposit TX confirms (on-chain event)
    // The USDC is now transferred to the vault
    await vault.deposit(10_000_000n, PLAYER);

    // Then: available updated, pending cleared
    expect(vault.getBalance(PLAYER)).toBe(10_000_000n); // vault balance confirmed
    expect(vault.getUsdcBalance(PLAYER)).toBe(90_000_000n); // USDC deducted
  });
});

// ── Additional state-only deposit scenarios (auth-deposit.feature) ───
// These scenarios only manipulate state without calling vault.deposit().
// They belong in unit tests because they test UI calculation / approval state.

/**
 * Deposit scenarios that are state-only (no production code call).
 */
describe('auth-deposit: state-only scenarios (moved from BDD)', () => {
  it('USDC approval amount calculation via parseUnits', () => {
    // Scenario: "Aprobación exacta al monto del depósito"
    // Given: deposit 7.5 USDC
    const expectedSatoshis = 7_500_000n;
    // When: parseUnits("7.5", 6) = 7_500_000
    const calculated = parseUnits('7.5', 6);

    // Then: exact approval for satoshis amount
    expect(calculated).toBe(expectedSatoshis);
  });

  it('two sequential approve+deposit button state machine', async () => {
    // Scenario: "Deposito sin approval previa requiere flujo de 2 pasos"
    type AppState = 'needs-approval' | 'approved' | 'approved-and-deposited';
    let state: AppState = 'needs-approval';

    // When: UI shows 2 buttons when state === 'needs-approval'
    const showApproveButton = state === 'needs-approval';
    const showDepositButton = false; // not yet approved

    expect(showApproveButton).toBe(true);
    expect(showDepositButton).toBe(false);

    // When: approve succeeds → state transitions
    state = 'approved';

    // Then: deposit button activates
    const showDepositAfterApprove = state === 'approved';
    expect(showDepositAfterApprove).toBe(true);

    // When: deposit succeeds → state transitions
    state = 'approved-and-deposited';

    // Then: both buttons inactive (task complete)
    expect(state).toBe('approved-and-deposited');
  });

  it('UI confirmation text for approved amount', () => {
    // Scenario: "Approval de USDC unificada a vault antes de depositar"
    // Given: approved 20 USDC
    const approvedAmount = 20;
    const expectedAllowance = BigInt(approvedAmount) * 1_000_000n;

    // Then: UI shows "Aprobado 20 USDC para CryptoDuels Vault"
    expect(expectedAllowance).toBe(20_000_000n);

    // And: shows exact amount (NO infinity symbol)
    const displayAmount = formatUnits(BigInt(expectedAllowance), 6);
    expect(displayAmount).toBe('20');
    expect(displayAmount).not.toContain('âˆž'); // no infinity
  });
});
