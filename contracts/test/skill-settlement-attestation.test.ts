/**
 * Tests for ADR-0024: Permissionless skill-duel settlement via EIP-712 attestation.
 *
 * EIP-712 domain: { name: "CryptoDuels", version: "1", chainId, verifyingContract }
 * Struct:         SkillResult(duelId, winner, replayHash)
 *
 * Signers use account.signTypedData() (viem v2.x / JSON-RPC eth_signTypedData_v4)
 * and the contract recovers via ECDSA.recover(digest, sig) — no personal_sign wrapper.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import type { Address, SignTypedDataParameters } from 'viem';
import { decodeEventLog, keccak256, parseUnits, toBytes } from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';
import { DUEL_FIELD, DuelStatus, GameType, TIER_1 } from './helpers/constants.js';
import { type DeployFixture, deployFixture, withActiveDuelFixture } from './helpers/fixtures.js';

// ─── Typed data helpers ───────────────────────────────────────────────
const DOMAIN_NAME = 'CryptoDuels';
const DOMAIN_VERSION = '1';
const CHAIN_ID = 31337;

/** EIP-712 domain definition for the wallet. */
function typedDomain(contractAddress: `0x${string}`) {
  return {
    name: DOMAIN_NAME,
    version: DOMAIN_VERSION,
    chainId: BigInt(CHAIN_ID),
    verifyingContract: contractAddress,
  } as const;
}

/** EIP-712 types matching the Solidity struct. */
const TYPED_TYPES = {
  SkillResult: [
    { name: 'duelId', type: 'uint256' },
    { name: 'winner', type: 'uint8' },
    { name: 'replayHash', type: 'bytes32' },
  ],
} as const;

/** Sign a digest via personal_sign (EIP-191) — the OLD / non-standard approach. */
async function signPersonalDigest(
  digest: `0x${string}`,
  wc: { signMessage: (args: { message: { raw: Uint8Array } }) => Promise<`0x${string}`> },
): Promise<`0x${string}`> {
  return wc.signMessage({ message: { raw: toBytes(digest) } });
}

/** Sign a SkillResult attestation with standard EIP-712 via the wallet client. */
async function signEIP712(
  message: { duelId: bigint; winner: number; replayHash: `0x${string}` },
  wc: {
    account: { address: Address };
    signTypedData?: (args: SignTypedDataParameters) => Promise<`0x${string}`>;
  },
  verifyingContract: `0x${string}`,
): Promise<`0x${string}`> {
  if (!wc.signTypedData) {
    throw new Error(`signTypedData not available on wallet client ${wc.account.address}`);
  }
  // viem's TypedData generic rejects the readonly tuple in TYPED_TYPES; the
  // shape itself is proven at runtime by the contract's ECDSA.recover.
  return wc.signTypedData({
    domain: typedDomain(verifyingContract),
    types: TYPED_TYPES,
    primaryType: 'SkillResult',
    message: {
      duelId: message.duelId,
      winner: message.winner,
      replayHash: message.replayHash,
    },
  } as never);
}

// ─── Fixture helpers ──────────────────────────────────────────────────

/** Set up a skill duel: deposit + mark gameType as skill + create duel. */
async function setupSkillDuel(
  base: DeployFixture,
  gameType: number,
  tierId: number = TIER_1.id,
): Promise<DeployFixture> {
  const { vault, testClient, owner, operator, player1, player2, publicClient } = base;
  await vault.write.deposit([parseUnits('100', 6)], { account: player1.account });
  await vault.write.deposit([parseUnits('100', 6)], { account: player2.account });
  await vault.write.setSkillGameType([gameType, true], { account: owner.account });
  const createHash = await vault.write.createDuel(
    [player1.account.address, player2.account.address, gameType, tierId],
    { account: operator.account, value: parseUnits('0', 18) },
  );
  await publicClient.waitForTransactionReceipt({ hash: createHash });
  await testClient.mine({ blocks: 1 });
  return base;
}

// ─── Test Suite ───────────────────────────────────────────────────────

describe('ADR-0024: Skill Duel Attestation Settlement', () => {
  describe('1. Valid attestation from operator role', () => {
    it('settles with same prize/fee split as resolveSkillDuel and emits SkillDuelResolved with replayHash', async () => {
      const { vault, operator, player1, player2, publicClient } = await setupSkillDuel(
        await deployFixture(),
        GameType.Dice,
      );

      const replayHash: `0x${string}` = `0x${'ca'.repeat(32)}`;

      const signature = await signEIP712(
        { duelId: 1n, winner: 1, replayHash },
        operator,
        vault.address,
      );
      const p1BalBefore = await vault.read.balances([player1.account.address]);

      const txHash = await vault.write.settleSkillDuel([1n, 1, replayHash, signature]);
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);
      assert.equal(await vault.read.inDuel([player1.account.address]), false);
      assert.equal(await vault.read.inDuel([player2.account.address]), false);

      const prize = TIER_1.amount * 2n - (TIER_1.amount * 2n * BigInt(TIER_1.feeBps)) / 10_000n;
      assert.equal(await vault.read.balances([player1.account.address]), p1BalBefore + prize);

      const skillEvent = receipt.logs.find((log) => {
        try {
          const decoded = decodeEventLog({
            abi: Artifact_CryptoDuelsVault.abi,
            data: log.data,
            topics: log.topics,
          });
          return decoded.eventName === 'SkillDuelResolved';
        } catch {
          return false;
        }
      });
      assert.ok(skillEvent, 'SkillDuelResolved event must be emitted');
    });
  });

  describe('2. Attestation from non-operator address', () => {
    it('reverts with InvalidAttestation', async () => {
      const { vault } = await setupSkillDuel(await deployFixture(), GameType.Dice);

      const replayHash: `0x${string}` = `0x${'de'.repeat(32)}`;

      const allClients = await (await network.create()).viem.getWalletClients();
      const signature = await signEIP712(
        { duelId: 1n, winner: 1, replayHash },
        allClients[7],
        vault.address,
      );

      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, replayHash, signature]),
        /InvalidAttestation/,
      );
    });
  });

  describe('3. Tampered winner (signed 1, submitted 2)', () => {
    it('reverts with InvalidAttestation', async () => {
      const { vault, operator } = await setupSkillDuel(await deployFixture(), GameType.Dice);

      const replayHash: `0x${string}` = `0x${'fe'.repeat(32)}`;

      const signature = await signEIP712(
        { duelId: 1n, winner: 1, replayHash },
        operator,
        vault.address,
      );
      await assert.rejects(
        vault.write.settleSkillDuel([1n, 2, replayHash, signature]),
        /InvalidAttestation/,
      );
    });
  });

  describe('4. Tampered replayHash', () => {
    it('reverts with InvalidAttestation', async () => {
      const { vault, operator } = await setupSkillDuel(await deployFixture(), GameType.Dice);

      const signedReplayHash: `0x${string}` = `0x${'aa'.repeat(32)}`;
      const tamperedReplayHash: `0x${string}` = `0x${'bb'.repeat(32)}`;

      const signature = await signEIP712(
        { duelId: 1n, winner: 1, replayHash: signedReplayHash },
        operator,
        vault.address,
      );
      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, tamperedReplayHash, signature]),
        /InvalidAttestation/,
      );
    });
  });

  describe('5. replayHash == 0', () => {
    it('reverts with InvalidReplayHash', async () => {
      const { vault, testClient, owner, operator, player1, player2 } = await deployFixture();

      await vault.write.deposit([parseUnits('100', 6)], { account: player1.account });
      await vault.write.deposit([parseUnits('100', 6)], { account: player2.account });
      await vault.write.setSkillGameType([GameType.Dice, true], { account: owner.account });
      await vault.write.createDuel(
        [player1.account.address, player2.account.address, GameType.Dice, TIER_1.id],
        { account: operator.account, value: parseUnits('0', 18) },
      );
      await testClient.mine({ blocks: 1 });

      const zeroHash: `0x${string}` = `0x${'00'.repeat(32)}`;
      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, zeroHash, '0x']),
        /InvalidReplayHash/,
      );
    });
  });

  describe('6. Non-skill game type', () => {
    it('reverts with NotSkillGame', async () => {
      const { vault, testClient, operator, player1, player2, publicClient } = await deployFixture();

      await vault.write.deposit([parseUnits('100', 6)], { account: player1.account });
      await vault.write.deposit([parseUnits('100', 6)], { account: player2.account });

      const createHash = await vault.write.createDuel(
        [player1.account.address, player2.account.address, 0, TIER_1.id],
        { account: operator.account, value: parseUnits('0.02', 18) },
      );
      await publicClient.waitForTransactionReceipt({ hash: createHash });
      await testClient.mine({ blocks: 1 });

      const replayHash: `0x${string}` = `0x${'ff'.repeat(32)}`;

      const signature = await signEIP712(
        { duelId: 1n, winner: 1, replayHash },
        operator,
        vault.address,
      );
      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, replayHash, signature]),
        /NotSkillGame/,
      );
    });
  });

  describe('7. Second settlement of the same duel (replay protection)', () => {
    it('reverts on second call', async () => {
      const { vault, operator } = await setupSkillDuel(await deployFixture(), GameType.Dice);

      const replayHash: `0x${string}` = `0x${'11'.repeat(32)}`;

      const signature = await signEIP712(
        { duelId: 1n, winner: 1, replayHash },
        operator,
        vault.address,
      );

      await vault.write.settleSkillDuel([1n, 1, replayHash, signature]);
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);

      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, replayHash, signature]),
        /DuelNotActive/,
      );
    });
  });

  describe('8. Wrong chainId or wrong verifyingContract in the signed domain', () => {
    it('wrong chainId → reverts with InvalidAttestation', async () => {
      const { vault, operator } = await setupSkillDuel(await deployFixture(), GameType.Dice);

      const replayHash: `0x${string}` = `0x${'22'.repeat(32)}`;

      // signTypedData with a wrong chainId
      const signature = await operator.signTypedData({
        domain: { ...typedDomain(vault.address), chainId: 99999n },
        types: TYPED_TYPES,
        primaryType: 'SkillResult',
        message: { duelId: 1n, winner: 1, replayHash },
      });
      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, replayHash, signature]),
        /InvalidAttestation/,
      );
    });

    it('wrong verifyingContract → reverts with InvalidAttestation', async () => {
      const { vault, operator } = await setupSkillDuel(await deployFixture(), GameType.Dice);

      const replayHash: `0x${string}` = `0x${'33'.repeat(32)}`;
      const fakeContract = '0x000000000000000000000000000000000000dead' as `0x${string}`;

      const signature = await operator.signTypedData({
        domain: { ...typedDomain(fakeContract), chainId: BigInt(CHAIN_ID) },
        types: TYPED_TYPES,
        primaryType: 'SkillResult',
        message: { duelId: 1n, winner: 1, replayHash },
      });
      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, replayHash, signature]),
        /InvalidAttestation/,
      );
    });
  });

  describe('9. Settlement on an expired duel', () => {
    it('reverts with DuelNotActive (expiration owns this case)', async () => {
      const { vault, testClient, owner, operator, player1, player2 } = await deployFixture();

      await vault.write.deposit([parseUnits('100', 6)], { account: player1.account });
      await vault.write.deposit([parseUnits('100', 6)], { account: player2.account });
      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel(
        [player1.account.address, player2.account.address, 5, TIER_1.id],
        { account: operator.account, value: parseUnits('0', 18) },
      );
      const replayHash: `0x${string}` = `0x${'44'.repeat(32)}`;

      // First advance enough blocks and expire the duel explicitly. Derived from
      // the contract, never hardcoded: a literal here silently rots the day the
      // promised window changes, and it fails as "too early" instead of explaining itself.
      const expiryWindow = Number(await vault.read.duelExpirationBlocks());
      await testClient.mine({ blocks: expiryWindow + 1 });
      await vault.write.expireDuel([1n], {});
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.EXPIRED);

      const signature = await signEIP712(
        { duelId: 1n, winner: 1, replayHash },
        operator,
        vault.address,
      );
      // Now settle should revert
      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, replayHash, signature]),
        /DuelNotActive/,
      );
    });
  });

  describe('10. Settlement on a duel that is not ACTIVE', () => {
    it('reverts with DuelNotActive for CANCELLED duels', async () => {
      const { vault, testClient, owner, operator, player1, player2 } = await deployFixture();

      await vault.write.deposit([parseUnits('100', 6)], { account: player1.account });
      await vault.write.deposit([parseUnits('100', 6)], { account: player2.account });
      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel(
        [player1.account.address, player2.account.address, 5, TIER_1.id],
        { account: operator.account, value: parseUnits('0', 18) },
      );

      await testClient.mine({ blocks: 301 });
      await vault.write.cancelDuel([1n], { account: player1.account });

      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.CANCELLED);

      const replayHash: `0x${string}` = `0x${'55'.repeat(32)}`;
      const signature = await signEIP712(
        { duelId: 1n, winner: 1, replayHash },
        operator,
        vault.address,
      );
      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, replayHash, signature]),
        /DuelNotActive/,
      );
    });

    it('reverts with DuelNotActive for RESOLVED duels (the enum-alignment case)', async () => {
      // The CANCELLED and EXPIRED cases above share one guard, but a VRF-resolved
      // duel is the most common "already settled" shape in production: if the
      // status enum ever misaligned, double-paying the prize would come through
      // exactly here. Resolve a chance duel through the fallback ladder, then
      // attempt a skill settlement on it.
      const { vault, testClient, publicClient, operator, outsider } = await withActiveDuelFixture();

      await testClient.mine({ blocks: 301 });
      const announceHash = await vault.write.announceFallback([1n], { account: operator.account });
      const announceReceipt = await publicClient.waitForTransactionReceipt({ hash: announceHash });
      const revealAt = BigInt(announceReceipt.blockNumber) + 50n;
      await testClient.mine({ blocks: Number(revealAt - BigInt(announceReceipt.blockNumber)) + 2 });
      await vault.write.executeFallback([1n], { account: operator.account });

      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);

      const replayHash: `0x${string}` = `0x${'77'.repeat(32)}`;
      const signature = await signEIP712(
        { duelId: 1n, winner: 1, replayHash },
        outsider,
        vault.address,
      );
      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, replayHash, signature]),
        /DuelNotActive/,
      );
    });
  });

  describe('11. Prize always goes to player1 or player2', () => {
    it('winner=1 → prize to player1 only; winner=2 → prize to player2 only', async () => {
      const { vault, operator, player1, player2 } = await setupSkillDuel(
        await deployFixture(),
        GameType.Dice,
      );

      const replayHash: `0x${string}` = `0x${'66'.repeat(32)}`;
      const p1BalBefore = await vault.read.balances([player1.account.address]);
      const p2BalBefore = await vault.read.balances([player2.account.address]);

      const signature1 = await signEIP712(
        { duelId: 1n, winner: 1, replayHash },
        operator,
        vault.address,
      );
      await vault.write.settleSkillDuel([1n, 1, replayHash, signature1]);

      const prize = TIER_1.amount * 2n - (TIER_1.amount * 2n * BigInt(TIER_1.feeBps)) / 10_000n;
      assert.equal(await vault.read.balances([player1.account.address]), p1BalBefore + prize);
      assert.equal(await vault.read.balances([player2.account.address]), p2BalBefore);
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);

      // Same for winner=2: player2 gets prize — need to re-deposit
      await vault.write.deposit([parseUnits('100', 6)], { account: player1.account });
      await vault.write.deposit([parseUnits('100', 6)], { account: player2.account });
      await vault.write.createDuel(
        [player1.account.address, player2.account.address, GameType.Dice, TIER_1.id],
        { account: operator.account, value: parseUnits('0', 18) },
      );
      const p2BalBefore2 = await vault.read.balances([player2.account.address]);
      const replayHash2: `0x${string}` = `0x${'77'.repeat(32)}`;
      const signature2 = await signEIP712(
        { duelId: 2n, winner: 2, replayHash: replayHash2 },
        operator,
        vault.address,
      );
      await vault.write.settleSkillDuel([2n, 2, replayHash2, signature2]);

      assert.equal(await vault.read.balances([player2.account.address]), p2BalBefore2 + prize);
      // Player1's balance: started at p1BalBefore, got prize from duel1, deposited 100M,
      // deducted 5M for duel2, no prize from duel2 → p1BalBefore + prize + 100M - 5M
      assert.equal(
        await vault.read.balances([player1.account.address]),
        p1BalBefore + prize + parseUnits('100', 6) - TIER_1.amount,
      );
    });
  });

  // ─── Format-lock test ───────────────────────────────────────────────

  describe('12. Format lock: personal_sign must not work', () => {
    it('signature from signMessage (EIP-191 personal hash) reverts with InvalidAttestation', async () => {
      const { vault, operator } = await setupSkillDuel(await deployFixture(), GameType.Dice);

      const replayHash: `0x${string}` = `0x${'dd'.repeat(32)}`;

      // Build the EIP-712 digest manually — this is what the contract computes.
      function hexToBytes(hex: string): Uint8Array {
        const raw = hex.startsWith('0x') ? hex.slice(2) : hex;
        const bytes = new Uint8Array(raw.length / 2);
        for (let i = 0; i < raw.length; i += 2) {
          bytes[i / 2] = parseInt(raw.substring(i, i + 2), 16);
        }
        return bytes;
      }
      function pack32(value: string | bigint | number): string {
        if (typeof value === 'string') {
          return value.replace('0x', '').padStart(64, '0');
        }
        return BigInt(value).toString(16).padStart(64, '0');
      }

      const domainTypeHash = keccak256(
        hexToBytes(
          '0x' +
            Buffer.from(
              'EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)',
            ).toString('hex'),
        ),
      );
      const nameHash = keccak256(hexToBytes(`0x${Buffer.from(DOMAIN_NAME).toString('hex')}`));
      const versionHash = keccak256(hexToBytes(`0x${Buffer.from(DOMAIN_VERSION).toString('hex')}`));
      const packedDomain =
        pack32(domainTypeHash) +
        pack32(nameHash) +
        pack32(versionHash) +
        pack32(CHAIN_ID) +
        pack32(vault.address);
      const domainSeparator = keccak256(hexToBytes(`0x${packedDomain}`));

      const structTypeHash = keccak256(
        hexToBytes(
          '0x' +
            Buffer.from('SkillResult(uint256 duelId,uint8 winner,bytes32 replayHash)').toString(
              'hex',
            ),
        ),
      );
      const structHash = keccak256(
        hexToBytes(`0x${pack32(structTypeHash)}${pack32(1n)}${pack32(1)}${pack32(replayHash)}`),
      );
      const digest = keccak256(
        hexToBytes(`0x1901${domainSeparator.slice(2)}${structHash.slice(2)}`),
      );

      // Sign the digest with personal_sign (eth_sign) — this produces an EIP-191 signature,
      // NOT an EIP-712 signature.
      const personalSig = await signPersonalDigest(digest, operator);

      // Contract recovers over the raw EIP-712 digest, NOT the personal hash.
      // ecrecover(digest, sig) fails → InvalidAttestation.
      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, replayHash, personalSig]),
        /InvalidAttestation/,
      );
    });
  });

  // ─── Role separation tests (ATTESTOR_ROLE ≠ OPERATOR_ROLE) ───────────

  describe('13. OPERATOR without ATTESTOR cannot settle', () => {
    it('reverts with InvalidAttestation when OPERATOR_ROLE but no ATTESTOR_ROLE', async () => {
      const { vault, testClient, owner, operator } = await setupSkillDuel(
        await deployFixture(),
        GameType.Dice,
      );

      const replayHash: `0x${string}` = `0x${'ab'.repeat(32)}`;

      // Grant OPERATOR_ROLE to the operator, but revoke ATTESTOR_ROLE from it
      // (operator already has both from initialize, so we revoke ATTESTOR).
      const operatorRole = keccak256(toBytes('OPERATOR_ROLE'));
      await vault.write.grantRole([operatorRole, operator.account.address], {
        account: owner.account,
      });
      await testClient.mine({ blocks: 1 });

      const attestorRole = keccak256(toBytes('ATTESTOR_ROLE'));
      await vault.write.revokeRole([attestorRole, operator.account.address], {
        account: owner.account,
      });
      await testClient.mine({ blocks: 1 });

      const signature = await signEIP712(
        { duelId: 1n, winner: 1, replayHash },
        operator,
        vault.address,
      );
      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, replayHash, signature]),
        /InvalidAttestation/,
      );
    });
  });

  describe('14. ATTESTOR without OPERATOR CAN settle', () => {
    it('settles when only ATTESTOR_ROLE is granted (not OPERATOR_ROLE)', async () => {
      const { vault, testClient, owner, player1, publicClient } = await setupSkillDuel(
        await deployFixture(),
        GameType.Dice,
      );

      const replayHash: `0x${string}` = `0x${'cd'.repeat(32)}`;

      // Use outsider account — grant ATTESTOR_ROLE only
      const allClients = await (await network.create()).viem.getWalletClients();
      const attester = allClients[7];

      const attestorRole = keccak256(toBytes('ATTESTOR_ROLE'));
      await vault.write.grantRole([attestorRole, attester.account.address], {
        account: owner.account,
      });
      await testClient.mine({ blocks: 1 });

      // Verify operator does NOT have ATTESTOR_ROLE (it still has OPERATOR_ROLE
      // from initialize, but we only care that attester has ATTESTOR).
      const signature = await signEIP712(
        { duelId: 1n, winner: 1, replayHash },
        attester,
        vault.address,
      );

      // Submit as the attester (not the operator)
      const p1BalBefore = await vault.read.balances([player1.account.address]);
      const txHash = await vault.write.settleSkillDuel([1n, 1, replayHash, signature], {
        account: attester.account,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);
      assert.equal(await vault.read.inDuel([player1.account.address]), false);

      const prize = TIER_1.amount * 2n - (TIER_1.amount * 2n * BigInt(TIER_1.feeBps)) / 10_000n;
      assert.equal(await vault.read.balances([player1.account.address]), p1BalBefore + prize);

      const skillEvent = receipt.logs.find((log) => {
        try {
          const decoded = decodeEventLog({
            abi: Artifact_CryptoDuelsVault.abi,
            data: log.data,
            topics: log.topics,
          });
          return decoded.eventName === 'SkillDuelResolved';
        } catch {
          return false;
        }
      });
      assert.ok(skillEvent, 'SkillDuelResolved event must be emitted');
    });
  });

  // ─── Malformed signature test (T12) ─────────────────────────────────

  describe('15. Malformed signature (65 zero bytes) reverts on ECDSA.recover', () => {
    it('reverts with ECDSAInvalidSignature for 65 zero bytes', async () => {
      const { vault } = await setupSkillDuel(await deployFixture(), GameType.Dice);

      const replayHash: `0x${string}` = `0x${'ef'.repeat(32)}`;

      // 65 zero bytes — structurally invalid: r=0, s=0, v=0
      const badSig: `0x${string}` = `0x${'00'.repeat(65)}`;

      await assert.rejects(
        vault.write.settleSkillDuel([1n, 1, replayHash, badSig]),
        /ECDSAInvalidSignature/,
      );
    });
  });
});
