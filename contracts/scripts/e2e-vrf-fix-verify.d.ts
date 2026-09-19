/**
 * E2E verification script for the VRF consumer fix.
 *
 * Previously createDuel passed msg.sender (operator EOA) as the VRF consumer,
 * so the TestnetVRFCoordinator called rawFulfillRandomSeed on the operator
 * instead of the vault. Now it passes address(this).
 *
 * Steps:
 *   0. Check current state, cancel any stuck ACTIVE duels
 *   1. Deposit USDC for both bot wallets (if needed)
 *   2. createDuel
 *   3. Verify vrfRequestHash is a real hash (not a block number)
 *   4. Call fulfillPending on TestnetVRF
 *   5. Verify duel status = RESOLVED
 *   6. Verify inDuel is false for both players
 *   7. Verify balances changed (winner got prize)
 *
 * Usage:
 *   cd contracts && npx tsx scripts/e2e-vrf-fix-verify.ts
 */
import 'dotenv/config';
//# sourceMappingURL=e2e-vrf-fix-verify.d.ts.map