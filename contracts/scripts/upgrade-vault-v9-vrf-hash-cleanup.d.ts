/**
 * UUPS upgrade v9 for CryptoDuelsVault on Saigon — VRF request hash struct cleanup.
 *
 * Engram tech-debt/vault-hygiene-post-v8 (#1626): V8 cleared the mapping
 * `vrfRequestToDuelId[reqHash]` on terminal paths but left the struct field
 * `duels[duelId].vrfRequestHash` pointing at the original request hash. V9
 * clears that struct field too, in three terminal paths for chance duels:
 *
 *   1. `_fulfillRandomSeed` success — after the existing mapping `delete`.
 *   2. `cancelDuel` — after state transitions.
 *   3. `emergencyCancel` — after state transitions.
 *
 * Skill duels never have a non-zero `vrfRequestHash` (set to bytes32(0) at
 * `createDuel`), so `resolveSkillDuel` and `resolveSkillDuelDraw` need no clear.
 *
 * No new storage variables, no new events, no new functions — pure bytecode
 * change. `upgradeToAndCall` with empty calldata; NO `reinitializer` needed.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-v9-vrf-hash-cleanup.ts
 *
 * Requires `DEPLOYER_PRIVATE_KEY` in `.env` (admin of the proxy).
 */
import 'dotenv/config';
//# sourceMappingURL=upgrade-vault-v9-vrf-hash-cleanup.d.ts.map