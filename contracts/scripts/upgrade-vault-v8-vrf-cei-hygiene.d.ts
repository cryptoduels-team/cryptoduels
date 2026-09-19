/**
 * UUPS upgrade v8 for CryptoDuelsVault on Saigon — VRF callback hygiene.
 *
 * Engram #1559: two pre-existing findings in `_fulfillRandomSeed` resolved.
 *
 *   1. Late VRF callbacks (duel already cancelled/resolved) used to silently
 *      return without clearing `vrfRequestToDuelId[reqHash]`, leaving stale
 *      mapping entries forever. V8 deletes the entry and emits a new
 *      `LateVrfCallback(duelId, reqHash, status)` event for telemetry.
 *
 *   2. Both `_fulfillRandomSeed` and `resolveSkillDuel` emitted their
 *      `DuelResolved` / `SkillDuelResolved` event AFTER `_distributeFee`.
 *      Defensive CEI ordering inverts that — event first, then fee
 *      distribution — so any future external interaction added to fee
 *      distribution cannot run before the state-change event lands on chain.
 *
 *   3. Successful resolve also deletes `vrfRequestToDuelId[reqHash]` (gas
 *      refund, no garbage storage).
 *
 * No new storage variables — pure bytecode change. `upgradeToAndCall` with
 * empty calldata; NO `reinitializer` needed.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-v8-vrf-cei-hygiene.ts
 *
 * Requires `DEPLOYER_PRIVATE_KEY` in `.env` (admin of the proxy).
 */
import 'dotenv/config';
//# sourceMappingURL=upgrade-vault-v8-vrf-cei-hygiene.d.ts.map