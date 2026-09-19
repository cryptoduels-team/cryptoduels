/**
 * Recover stuck duels on Saigon post-V6 upgrade.
 * Operator calls emergencyCancel for duelIds passed via CLEAR_DUEL_IDS env var.
 * Deployer key holds OPERATOR_ROLE on Saigon.
 *
 * The duels() ABI mirrors struct Duel in CryptoDuelsVault.sol (8 fields).
 * Verified 2026-08-28: player1, player2, amount, gameType, tier, status,
 * createdBlock, vrfRequestHash — all present and correctly typed.
 */
import 'dotenv/config';
//# sourceMappingURL=recover-stuck-duels-saigon.d.ts.map