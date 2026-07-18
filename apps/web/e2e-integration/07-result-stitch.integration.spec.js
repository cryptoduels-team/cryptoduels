/**
 * RED-7 — Result stitch: UI winner matches on-chain winner (Axis A + C-1).
 *
 * The STITCH under test:
 *   1. Two players go through the full UI flow (connect → deposit → lobby →
 *      matchmaking → duel).
 *   2. The worker creates the duel and the VRF bot fulfills the randomness.
 *   3. Both contexts show either "¡Ganaste!" or "Perdiste".
 *   4. We read the on-chain `DuelResolved` winner from the chain, resolve
 *      the matching context by address, and assert the UI heading in each
 *      context agrees with the on-chain ground truth.
 *
 * If the heading shown to the winner's address says "Perdiste", or vice versa,
 * that is a FLOW finding — a real stitch/behavior bug.
 *
 * Balance deltas and the fund-safety invariant are asserted after resolution
 * to verify the on-chain accounting side of the stitch.
 *
 * @design Mirrors 03-two-player-match (UI flow) and 04-full-duel (chain
 *   assertions). The UI flow uses the same fixture/wallet patterns as 03;
 *   the on-chain extraction borrows `waitForDuelResolved` from 04.
 *
 * @security On-chain winner is the source of truth — NEVER the WS payload
 *   alone. This spec fails loud if the UI disagrees with the chain.
 */
import { parseUnits } from 'viem';
import { test, expect } from './fixtures/two-players';
import { connectWalletUI } from './fixtures/wallet-mock';
import { depositAsPlayer, waitForDuelResolved } from './fixtures/chain-actions';
import { assertVaultInvariant, getFeeReceivers, getVaultBalance, publicClient, } from './fixtures/chain-helpers';
import { PLAYER_A, PLAYER_B } from './fixtures/wallet-mock';
const TIER_AMOUNT = parseUnits('1', 6); // tier 1 = 1 USDC entry
const TIER_FEE_BPS = 500; // 5%
const DEPOSIT_PER_PLAYER = parseUnits('20', 6); // headroom above tier entry
test.describe('F2-P0 RED-7 · result stitch — UI winner == on-chain winner', () => {
    test.setTimeout(120_000);
    test('UI winner heading matches on-chain DuelResolved.winner; balances + invariant hold', async ({ playerA, playerB }) => {
        test.slow();
        await test.step('Pre-fund both players via chain helper (bypasses UI deposit flow)', async () => {
            await depositAsPlayer(playerA.player.privateKey, DEPOSIT_PER_PLAYER);
            await depositAsPlayer(playerB.player.privateKey, DEPOSIT_PER_PLAYER);
        });
        // Capture pre-duel balances BEFORE entering the queue.
        // Sequential reads: parallel RPC calls on the same chain state can race
        // with each other and with the on-chain nonce sequence.
        const balanceABefore = await getVaultBalance(PLAYER_A.address);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const balanceBBefore = await getVaultBalance(PLAYER_B.address);
        // Capture fromBlock BEFORE the players enter the lobby so the later
        // waitForDuelResolved event scan covers the block that contains the
        // DuelResolved log.
        const fromBlock = await publicClient.getBlockNumber();
        await test.step('Both connect wallet and navigate to lobby', async () => {
            for (const { page, player } of [playerA, playerB]) {
                // react-doctor-disable-next-line react-doctor/async-await-in-loop
                await page.goto('/wallet/deposit');
                await page.waitForLoadState('networkidle');
                await connectWalletUI(page, player);
            }
        });
        await test.step('Both select Cara o cruz tier 1 and join queue', async () => {
            // 'Cara o cruz' is the default game (game=0, CoinFlip). Both players
            // MUST select the same game+tier — the worker pairs by gameType+tier.
            // engram #1681 was exactly a per-player game-type mismatch.
            for (const { page } of [playerA, playerB]) {
                // react-doctor-disable-next-line react-doctor/async-await-in-loop
                await page.goto('/lobby');
                const tierGrid = page.getByRole('radiogroup', { name: /selecciona tu tarifa/i });
                await tierGrid.getByRole('radio').first().click();
                await page.getByRole('button', { name: /buscar oponente/i }).click();
                await page.waitForURL('**/matchmaking**');
            }
        });
        await test.step('Both receive ¡oponente encontrado!', async () => {
            await Promise.all([playerA.page, playerB.page].map((page) => expect(page.getByText(/¡oponente encontrado!/i)).toBeVisible({ timeout: 15_000 })));
        });
        await test.step('Both navigate to duel page', async () => {
            await Promise.all([playerA.page, playerB.page].map((page) => page.waitForURL('**/duel**', { timeout: 15_000 })));
        });
        // Extract duelId from the match:found WS message BEFORE waiting for the
        // result — match:found payload is { duelId, opponent, gameType, entryAmount }.
        // The WS interceptor stores the raw envelope so duelId is at
        // msg.payload.payload.duelId (outer: { type, correlationId, payload: {...} }).
        // Using match:found is more reliable than duel:resolved for duelId extraction
        // because it arrives earlier and is guaranteed to be present.
        const matchFoundMsg = await playerA.page.waitForFunction(() => {
            const msgs = window.__wsMessages ?? [];
            return msgs.find((m) => m.direction === 'received' && m.type === 'match:found');
        }, undefined, { timeout: 15_000 });
        const matchFoundRaw = await matchFoundMsg.jsonValue();
        const duelIdStr = matchFoundRaw.payload.payload?.duelId;
        expect(duelIdStr).toBeDefined();
        const duelId = BigInt(duelIdStr);
        await test.step('Both see result heading (¡Ganaste! or Perdiste)', async () => {
            // VRF bot auto-fulfills within ~1s on hardhat.
            await Promise.all([playerA.page, playerB.page].map((page) => expect(page.getByText(/¡ganaste!|perdiste/i).first()).toBeVisible({ timeout: 30_000 })));
        });
        await test.step('Read on-chain DuelResolved winner — this is the source of truth', async () => {
            const resolved = await waitForDuelResolved(duelId, fromBlock, 20_000);
            expect([PLAYER_A.address, PLAYER_B.address]).toContain(resolved.winner);
            // === STITCH ASSERTION ===
            // Map the on-chain winner address to the corresponding Playwright context.
            // Case-insensitive comparison — the chain emits a checksum address;
            // our constants are lower-case deterministic keys.
            const winnerIsA = resolved.winner.toLowerCase() === PLAYER_A.address.toLowerCase();
            const [winnerCtx, loserCtx] = winnerIsA
                ? [playerA, playerB]
                : [playerB, playerA];
            // The UI heading in the winner's context MUST show "¡Ganaste!".
            // If it shows "Perdiste", the stitch is broken — this is a FLOW bug.
            await expect(winnerCtx.page.getByRole('heading', { level: 1, name: /¡ganaste!/i })).toBeVisible({ timeout: 5_000 });
            // The UI heading in the loser's context MUST show "Perdiste".
            await expect(loserCtx.page.getByRole('heading', { level: 1, name: /perdiste/i })).toBeVisible({ timeout: 5_000 });
            // Verify prize math.
            const pot = TIER_AMOUNT * 2n;
            const expectedFee = (pot * BigInt(TIER_FEE_BPS)) / 10000n;
            const expectedPrize = pot - expectedFee;
            expect(resolved.fee).toBe(expectedFee);
            expect(resolved.prize).toBe(expectedPrize);
            // Balance deltas — winner +prize-entry, loser -entry.
            const balanceAAfter = await getVaultBalance(PLAYER_A.address);
            // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
            const balanceBAfter = await getVaultBalance(PLAYER_B.address);
            if (winnerIsA) {
                // A: -entry + prize = TIER_AMOUNT - expectedFee
                expect(balanceAAfter - balanceABefore).toBe(TIER_AMOUNT - expectedFee);
                expect(balanceBAfter - balanceBBefore).toBe(-TIER_AMOUNT);
            }
            else {
                expect(balanceBAfter - balanceBBefore).toBe(TIER_AMOUNT - expectedFee);
                expect(balanceAAfter - balanceABefore).toBe(-TIER_AMOUNT);
            }
        });
        await test.step('Fund-safety invariant holds after full lifecycle', async () => {
            const feeReceivers = getFeeReceivers();
            expect(feeReceivers).toHaveLength(3);
            await assertVaultInvariant([PLAYER_A.address, PLAYER_B.address], feeReceivers);
        });
    });
});
//# sourceMappingURL=07-result-stitch.integration.spec.js.map