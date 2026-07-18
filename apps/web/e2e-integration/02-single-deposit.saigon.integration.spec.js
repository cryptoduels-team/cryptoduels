/**
 * Saigon F2-P0 RED-2 — Single-player deposit on Saigon real.
 *
 * Verifies that:
 *   1. The `approve` + `deposit` sequence signs correctly with PRIVATE_KEY_PLAYER_A
 *      against the Saigon RPC.
 *   2. The deployed Vault's on-chain `balances[player]` increases by EXACTLY the
 *      deposited amount (no off-by-1 wei, no rounding).
 *   3. The fund-safety invariant holds against the official Saigon USDC contract.
 *
 * @design Bypass-UI — same strategy as the hardhat variant (RED-2). The deposit
 *   UI flow is independently broken by wagmi v2 + Next 16 dev cycle (engram-#1099)
 *   and that bug is orthogonal to fund correctness. The on-chain invariant is the
 *   real acceptance criterion.
 *
 * @security This spec runs against MAINNET-shaped infrastructure (real USDC ERC20,
 *   real OP Stack gas, real RPC rate limits) without spending real money. It is
 *   the closest pre-launch proof that the deposit flow works against the actual
 *   Ronin chain, not a hardhat simulation.
 *
 * @scope Phase B — single-player path. RED-3 (two-deposits) covers the multi-player
 *   path, RED-4 (full-duel) covers the lifecycle, RED-5 (withdraw) covers the exit.
 */
import { parseUnits } from 'viem';
import { getSaigonVaultBalance } from './fixtures/chain-helpers.saigon';
import { assertInvariantPreservedSince, captureInvariantSnapshot, depositAsPlayerSaigon, } from './fixtures/saigon-actions';
import { expect, saigonTest } from './fixtures/saigon-players';
const DEPOSIT = parseUnits('10', 6); // 10 USDC
saigonTest.describe('F2-P0 Saigon RED-2 · single-player deposit', () => {
    // Saigon block time ~150 ms × finality confirmations + RPC roundtrips — wider
    // than hardhat instant. 60 s covers approve + deposit + read deltas with
    // headroom for transient RPC blips.
    saigonTest.setTimeout(60_000);
    saigonTest('player A deposits 10 USDC → vault balance += 10 USDC', async ({ playerA }) => {
        // Snapshot the invariant baseline BEFORE any mutation. The delta-based
        // assertion that follows is outcome-independent of any USDC orphan the
        // Vault may already hold from prior testing — only what THIS test changes
        // counts.
        const snapshot = await captureInvariantSnapshot([playerA.address]);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const { approveTx, depositTx, depositBlock } = await depositAsPlayerSaigon(playerA.privateKey, DEPOSIT);
        expect(approveTx).toMatch(/^0x[0-9a-fA-F]{64}$/);
        expect(depositTx).toMatch(/^0x[0-9a-fA-F]{64}$/);
        // Block-pinned reads: balanceBefore at (depositBlock - 1), balanceAfter at
        // depositBlock. Delta is exactly DEPOSIT regardless of concurrent VRF
        // callbacks that may credit prize to playerA between wall-clock reads.
        const balanceBefore = await getSaigonVaultBalance(playerA.address, depositBlock - 1n);
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const balanceAfter = await getSaigonVaultBalance(playerA.address, depositBlock);
        expect(balanceAfter - balanceBefore).toBe(DEPOSIT);
        // Fund-safety invariant DELTA must hold after the deposit.
        await assertInvariantPreservedSince(snapshot, [playerA.address]);
    });
});
//# sourceMappingURL=02-single-deposit.saigon.integration.spec.js.map