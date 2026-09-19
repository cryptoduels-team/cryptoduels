import assert from 'node:assert/strict';
import type { deployFixture } from './fixtures.js';

type Fixture = Awaited<ReturnType<typeof deployFixture>>;

/**
 * Verifica la invariante contable global del vault:
 *
 *   sum(balances[]) + totalEscrow + sum(accumulatedFees[]) == USDC.balanceOf(vault)
 *
 * Es la propiedad `INV-Accounting` formalizada en `docs/constitutions/VAULT-CONSTITUTION.md` §1.
 * Si alguna vez se viola, los fondos se crean o se destruyen — ambos son
 * fallos catastróficos del custodio.
 *
 * Uso (todos los call sites pasan listas explícitas — no auto-discovery):
 *
 *   await assertAccountingInvariant({
 *     vault, usdc,
 *     players:      [player1.account.address, player2.account.address],
 *     feeReceivers: [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
 *   });
 */
export async function assertAccountingInvariant(opts: {
  vault: Fixture['vault'];
  usdc: Fixture['usdc'];
  players: readonly string[];
  feeReceivers: readonly string[];
}): Promise<void> {
  const { vault, usdc, players, feeReceivers } = opts;

  // Lecturas en paralelo — las llamadas son independientes y N puede crecer.
  const [balances, escrow, fees, contractUsdc] = await Promise.all([
    Promise.all(players.map((p) => vault.read.balances([p as `0x${string}`]))),
    vault.read.totalEscrow(),
    Promise.all(feeReceivers.map((r) => vault.read.accumulatedFees([r as `0x${string}`]))),
    usdc.read.balanceOf([vault.address]),
  ]);

  const sumBalances = balances.reduce((acc, b) => acc + b, 0n);
  const sumFees = fees.reduce((acc, f) => acc + f, 0n);

  assert.equal(
    sumBalances + escrow + sumFees,
    contractUsdc,
    `INV-Accounting violated: balances(${sumBalances}) + escrow(${escrow}) + fees(${sumFees}) = ${sumBalances + escrow + sumFees} != USDC(${contractUsdc})`,
  );
}
