import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { zeroHash } from 'viem';
import { DUEL_FIELD, DuelStatus, TIER_1 } from './constants.js';
import { withActiveDuelFixture } from './fixtures.js';

/**
 * Sentinel: validates that `DUEL_FIELD.X` points to the correct field of the
 * `Duel` struct in `CryptoDuelsVault.sol`.
 *
 * See the original large test for rationale: PR #252 (wrong index 6 → #253 fix
 * to index 5). Each test validates one field's type and value so that a
 * structural regression on any single field is caught immediately.
 */

describe('INV-StructFieldsAlignment (sentinel): DUEL_FIELD ↔ Duel struct on-chain', () => {
  it('player1 points to an address equal to the fixture player1', async () => {
    const { vault, player1 } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    assert.equal(
      typeof duel[DUEL_FIELD.player1],
      'string',
      'player1 should be string (hex address)',
    );
    assert.equal(
      (duel[DUEL_FIELD.player1] as string).toLowerCase(),
      player1.account.address.toLowerCase(),
      'DUEL_FIELD.player1 should point to player1',
    );
  });

  it('player2 points to an address equal to the fixture player2', async () => {
    const { vault, player2 } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    assert.equal(
      typeof duel[DUEL_FIELD.player2],
      'string',
      'player2 should be string (hex address)',
    );
    assert.equal(
      (duel[DUEL_FIELD.player2] as string).toLowerCase(),
      player2.account.address.toLowerCase(),
      'DUEL_FIELD.player2 should point to player2',
    );
  });

  it('amount is bigint equal to 5_000_000 (tier 1 = 5 USDC)', async () => {
    const { vault } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    assert.equal(typeof duel[DUEL_FIELD.amount], 'bigint', 'amount should be bigint');
    assert.equal(duel[DUEL_FIELD.amount], 5_000_000n, 'amount tier 1 = 5 USDC');
  });

  it('gameType is number 0 (CoinFlip) for the fixture', async () => {
    const { vault } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    assert.equal(typeof duel[DUEL_FIELD.gameType], 'number', 'gameType should be number (uint8)');
    assert.equal(duel[DUEL_FIELD.gameType], 0, 'fixture gameType is CoinFlip (0)');
  });

  it('tier is number 1 for the fixture', async () => {
    const { vault } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    assert.equal(typeof duel[DUEL_FIELD.tier], 'number', 'tier should be number (uint8)');
    assert.equal(duel[DUEL_FIELD.tier], 1, 'fixture tier is 1');
  });

  it('status is ACTIVE after createDuel (historical bug guard — index 5)', async () => {
    const { vault } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    assert.equal(typeof duel[DUEL_FIELD.status], 'number', 'status should be number (uint8 enum)');
    assert.equal(
      duel[DUEL_FIELD.status],
      DuelStatus.ACTIVE,
      'status after createDuel must be ACTIVE — if this fails, DUEL_FIELD.status points to the wrong field',
    );
  });

  it('createdBlock is bigint > 0 (real block number)', async () => {
    const { vault } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    assert.equal(typeof duel[DUEL_FIELD.createdBlock], 'bigint', 'createdBlock should be bigint');
    assert.ok(
      (duel[DUEL_FIELD.createdBlock] as bigint) > 0n,
      'createdBlock must be > 0 (real block number)',
    );
  });

  it('vrfRequestHash is a 66-char hex string that is not zeroHash', async () => {
    const { vault } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    const reqHash = duel[DUEL_FIELD.vrfRequestHash] as string;
    assert.equal(typeof reqHash, 'string', 'vrfRequestHash should be string (hex bytes32)');
    assert.ok(reqHash.startsWith('0x'), 'vrfRequestHash must start with 0x');
    assert.equal(reqHash.length, 66, 'vrfRequestHash must be 32 bytes (66 chars)');
    assert.notEqual(reqHash, zeroHash, 'active duel reqHash must not be zero');
  });

  it('drawSeed is bigint (uint256)', async () => {
    const { vault } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    assert.equal(typeof duel[DUEL_FIELD.drawSeed], 'bigint', 'drawSeed should be bigint (uint256)');
  });

  it('drawSeedStored is boolean', async () => {
    const { vault } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    assert.equal(
      typeof duel[DUEL_FIELD.drawSeedStored],
      'boolean',
      'drawSeedStored should be boolean',
    );
  });

  it('feeBpsAtMatch is number in {0, TIER_1.feeBps}', async () => {
    const { vault } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    assert.equal(
      typeof duel[DUEL_FIELD.feeBpsAtMatch],
      'number',
      'feeBpsAtMatch should be number (uint16)',
    );
    const feeBpsAtMatch = duel[DUEL_FIELD.feeBpsAtMatch] as number;
    assert.ok(
      feeBpsAtMatch === 0 || feeBpsAtMatch === TIER_1.feeBps,
      `feeBpsAtMatch must be 0 or ${TIER_1.feeBps}, is ${feeBpsAtMatch}`,
    );
  });

  it('skillAtMatch is number in {0, 1, 2}', async () => {
    const { vault } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);
    assert.equal(
      typeof duel[DUEL_FIELD.skillAtMatch],
      'number',
      'skillAtMatch should be number (uint8)',
    );
    const skillAtMatch = duel[DUEL_FIELD.skillAtMatch] as number;
    assert.ok(
      skillAtMatch === 0 || skillAtMatch === 1 || skillAtMatch === 2,
      `skillAtMatch must be 0|1|2, is ${skillAtMatch}`,
    );
  });
});
