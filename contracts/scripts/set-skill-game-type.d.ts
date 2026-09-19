/**
 * Admin tx: setSkillGameType(gameType, true) on Saigon.
 *
 * Idempotent: reads isSkillGameType[GAME_TYPE] first. If already enabled,
 * logs and exits 0 without sending a transaction.
 *
 * Safety checks performed BEFORE tx:
 *   1. deployer holds DEFAULT_ADMIN_ROLE — required by onlyRole guard
 *   2. contract is not paused (setSkillGameType is not pause-gated, but
 *      surface it as a warning so the operator knows the vault state)
 *
 * After tx confirmation:
 *   Re-reads isSkillGameType[GAME_TYPE] and asserts === true. Non-zero exit
 *   if post-tx verification fails.
 *
 * Usage:
 *   cd contracts
 *   npx tsx scripts/set-skill-game-type.ts
 *
 * Requires contracts/.env with:
 *   DEPLOYER_PRIVATE_KEY=0x<64-hex-chars>
 *   SAIGON_RPC_URL=https://saigon-testnet.roninchain.com/rpc  (optional)
 *
 * @security money-path: enables Pong game type for on-chain resolution.
 *   All state changes are verified post-tx. Idempotent re-runs are safe.
 */
import 'dotenv/config';
//# sourceMappingURL=set-skill-game-type.d.ts.map