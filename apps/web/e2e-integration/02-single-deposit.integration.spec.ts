/**
 * RED-2 — Single-player deposit (wallet ↔ chain wiring).
 *
 * Verifies that:
 *   1. The injected `window.ethereum` lets the frontend connect player A
 *   2. The deposit UI executes the full approve → deposit flow
 *   3. The vault's on-chain `balances[playerA]` increases by EXACTLY the
 *      deposited amount (no off-by-1 wei, no rounding)
 *
 * @status F2-P0.a stack base is green (RED-1 5/5). RED-2 is currently a
 *   spec-only red — `useAccount()` inconsistency between ConnectButton
 *   and `useDepositFlow` blocks the deposit step. See engram #1097 for
 *   the full diagnostic log. RED-2 will go green in F2-P0.b.
 */

import { parseUnits } from 'viem';
import { test, expect } from './fixtures/two-players';
import { connectWalletUI } from './fixtures/wallet-mock';
import { getVaultBalance } from './fixtures/chain-helpers';

const DEPOSIT = parseUnits('10', 6); // 10 USDC

test.describe('F2-P0 RED-2 · single-player deposit', () => {
  test('player A connects → deposits 10 USDC → vault balance += 10 USDC', async ({ playerA }) => {
    const { page, player } = playerA;

    // Capture page log for diagnostic on failure
    const pageLog: string[] = [];
    page.on('console', (msg) => pageLog.push(`[${msg.type()}] ${msg.text()}`));
    page.on('pageerror', (err) => pageLog.push(`[pageerror] ${err.message}`));

    await test.step('Navigate to deposit page and connect wallet', async () => {
      // Go directly to /wallet/deposit and connect there. The wagmi
      // injected() connector does not persist across page navigations
      // in this fixture — same-page connect avoids the rehydration race.
      await page.goto('/wallet/deposit');
      await connectWalletUI(page, player);
    });

    const balanceBefore = await getVaultBalance(player.address);

    await test.step('Deposit 10 USDC via UI (approve + deposit)', async () => {
      const amountInput = page.getByRole('textbox', { name: /monto en usdc/i });
      await amountInput.fill('10.00');

      const approveBtn = page.getByRole('button', { name: /aprobar 10\.00 usdc/i });
      await expect(approveBtn).toBeEnabled();
      await approveBtn.click();

      // The deposit button (or "Depositado") only appears AFTER the approve
      // tx confirms AND useAccount() in useDepositFlow returns the address.
      // The latter is currently the failing condition (T6 follow-up).
      try {
        await expect(
          page.getByRole('button', { name: /depositar 10\.00 usdc|depositado/i }),
        ).toBeVisible({ timeout: 30_000 });
      } catch (err) {
        console.error('[RED-2] deposit button never appeared. Page log (last 50):');
        for (const line of pageLog.slice(-50)) console.error(' ', line);
        throw err;
      }
    });

    await test.step('Verify on-chain balance changed by exactly 10 USDC', async () => {
      const balanceAfter = await getVaultBalance(player.address);
      const delta = balanceAfter - balanceBefore;
      expect(delta).toBe(DEPOSIT);
    });
  });
});
