/**
 * RED-2b — Deposit cascade UI flow (single-player, no matchmaking).
 *
 * Closes the coverage gap documented in engram #1646
 * (`tech-debt/integration-deposit-cascade-ui-coverage`): no existing
 * integration spec actually drives the deposit cascade through the UI.
 * Spec `02-single-deposit.integration.spec.ts` bypasses the UI by calling
 * `depositAsPlayer` directly via viem `WalletClient`; spec `03-two-player-match`
 * is the only UI flow spec but is gated by downstream blockers (engrams #1696
 * WS-not-connected, #1681 matchmaking pairing — both for two-player flows).
 *
 * This spec exercises ONLY the deposit UI path with a single player:
 *   1. Navigate to `/wallet/deposit`
 *   2. Click "Conectar billetera" (drives wagmi connect handshake)
 *   3. Fill amount (drives `useDepositFlow` form state)
 *   4. Click "Aprobar X USDC" (single-click cascade: approve tx → deposit tx)
 *   5. Wait for "Depositado" CTA (`useDepositFlow` terminal state)
 *   6. Assert on-chain delta: `balances[player] += amount`
 *
 * Why single-player: deposit cascade does not depend on WebSocket matchmaking
 * or any two-player coordination. Extracting it as a standalone spec means
 * regressions in deposit UI surface FAST and are not masked by the multi-layer
 * spec 03 cascade. The on-chain assertion gives the same fund-safety guarantee
 * spec 02 provides, plus exercises the UI orchestration layer that drove the
 * wagmi post-connect oscillation bug (PR #442, engram #1659).
 *
 * @security The on-chain assertion is the authoritative acceptance criterion.
 *   The UI dance through `useDepositFlow` is verified to actually land the
 *   approve + deposit txs the wallet bridge signs.
 */
import { parseUnits } from 'viem';
import { assertVaultInvariant, getVaultBalance } from './fixtures/chain-helpers';
import { test, expect } from './fixtures/two-players';
import { connectWalletUI } from './fixtures/wallet-mock';
const DEPOSIT_AMOUNT = parseUnits('10', 6); // 10 USDC
test.describe('F2-P0 RED-2b · deposit cascade UI (single-player)', () => {
    test('player A drives UI deposit cascade → vault balance += 10 USDC', async ({ playerA }) => {
        test.slow(); // UI cascade legitimately takes 30-60s under the integration stack
        const { page, player } = playerA;
        const balanceBefore = await getVaultBalance(player.address);
        await test.step('Navigate + connect wallet', async () => {
            await page.goto('/wallet/deposit');
            // Hydration guard — `next start` may be mid-hydration when the test
            // arrives. Matches the pattern in spec 03 step 1.
            await page.waitForLoadState('networkidle');
            await connectWalletUI(page, player);
        });
        await test.step('Fill amount and trigger approve+deposit cascade', async () => {
            await page.getByRole('textbox', { name: /monto en usdc/i }).fill('10.00');
            // `useDepositFlow` drives approve tx then deposit tx from a single click.
            // The Aprobar CTA's accessible name embeds the formatted amount.
            await page.getByRole('button', { name: /aprobar 10\.00 usdc/i }).click();
            // Terminal state — `Depositado` appears once the deposit tx is mined and
            // the on-chain `Deposited` event is reflected in the local store.
            await expect(page.getByRole('button', { name: /depositado/i })).toBeVisible({
                timeout: 60_000,
            });
        });
        await test.step('Verify on-chain delta + fund-safety invariant', async () => {
            const balanceAfter = await getVaultBalance(player.address);
            expect(balanceAfter - balanceBefore).toBe(DEPOSIT_AMOUNT);
            // Fund-safety invariant must hold after the UI-driven deposit.
            await assertVaultInvariant([player.address], []);
        });
    });
});
//# sourceMappingURL=02-deposit-ui.integration.spec.js.map