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
export declare function assertAccountingInvariant(opts: {
    vault: Fixture['vault'];
    usdc: Fixture['usdc'];
    players: readonly string[];
    feeReceivers: readonly string[];
}): Promise<void>;
export {};
//# sourceMappingURL=assertions.d.ts.map