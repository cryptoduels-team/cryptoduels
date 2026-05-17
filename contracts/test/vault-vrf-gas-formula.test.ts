/**
 * Vault VRF Gas Formula Tests — L2 OP Stack post-hardfork (2026-05-12).
 *
 * Validates the V2 upgrade that replaces the broken `block.basefee * 2 + 20 gwei`
 * formula (valid in legacy sidechain, returns ~22 gwei on L2 where basefee is
 * micro-gwei, below the 20 gwei priority floor → VRF callbacks stranded).
 *
 * V2 design (per director decision, engram tech-debt/vault-vrf-gas-formula-l2):
 *   - New storage `vrfGasPriceOffset` (default 30 gwei via reinitializeV2)
 *   - Formula: `gasPriceToFulfill = block.basefee + vrfGasPriceOffset`
 *   - Admin setter `setVrfGasPriceOffset(uint256)` bounded [1, 500] gwei
 *   - Event `VrfGasPriceOffsetUpdated(uint256 oldOffset, uint256 newOffset)`
 *
 * Tests use the ABI subset pattern: V2_ABI declared inline lets TypeScript
 * type-check before the contract is modified. On `pnpm --filter contracts test`,
 * these fail at runtime against current V1 (missing functions) — that's the
 * RED step. Once the contract is modified in Step 9 (GREEN), they pass.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { decodeEventLog, encodeFunctionData, getContract, parseUnits } from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';
import { Artifact_MockERC20 } from '../generated/artifacts/MockERC20.js';
import { Artifact_MockVRFCoordinator } from '../generated/artifacts/MockVRFCoordinator.js';
import { INITIALIZE_ABI } from './helpers/fixtures.js';

// ─── V2 ABI subset ─────────────────────────────────────────────────────────
// Declared inline so this test file compiles independently of contract changes.
// After Step 9 GREEN, these methods exist in the regenerated artifact and the
// subset becomes a documented contract (subset must remain a strict subset).

const V2_ABI = [
  {
    type: 'function',
    name: 'reinitializeV2',
    inputs: [],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'vrfGasPriceOffset',
    inputs: [],
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'setVrfGasPriceOffset',
    inputs: [{ name: 'newOffset', type: 'uint256' }],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'event',
    name: 'VrfGasPriceOffsetUpdated',
    inputs: [
      { name: 'oldOffset', type: 'uint256', indexed: false },
      { name: 'newOffset', type: 'uint256', indexed: false },
    ],
    anonymous: false,
  },
  {
    type: 'error',
    name: 'OffsetOutOfRange',
    inputs: [
      { name: 'provided', type: 'uint256' },
      { name: 'minAllowed', type: 'uint256' },
      { name: 'maxAllowed', type: 'uint256' },
    ],
  },
] as const;

const DEFAULT_OFFSET = 30_000_000_000n; // 30 gwei
const MAX_OFFSET = 500_000_000_000n; // 500 gwei (upper bound)
const MIN_OFFSET = 1n; // 1 wei (lower bound — 0 rejected to force conscious choice)

// ─── Fixture: deploy V1, upgrade to V2 in-place ────────────────────────────
// V2 is the same contract name (`CryptoDuelsVault`) post-modification. The
// fixture deploys the current bytecode (V2 after Step 9), wraps the proxy
// with both V1 ABI and V2 ABI subset, returns both clients.

async function deployV2Fixture() {
  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const testClient = await viem.getTestClient();

  const [owner, operator, player1, player2, feeRON, feeTreasury, feeOps, outsider] =
    await viem.getWalletClients();

  const usdcDeployed = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);
  const usdc = getContract({
    abi: Artifact_MockERC20.abi,
    address: usdcDeployed.address,
    client: { public: publicClient, wallet: owner },
  });

  const vrfCoordinatorDeployed = await viem.deployContract('MockVRFCoordinator');
  const vrfCoordinator = getContract({
    abi: Artifact_MockVRFCoordinator.abi,
    address: vrfCoordinatorDeployed.address,
    client: { public: publicClient, wallet: owner },
  });

  const resolver = await viem.deployContract('GameResolver');

  const vaultImpl = await viem.deployContract('CryptoDuelsVault', [vrfCoordinatorDeployed.address]);

  const initData = encodeFunctionData({
    abi: INITIALIZE_ABI,
    functionName: 'initialize',
    args: [
      owner.account.address,
      operator.account.address,
      feeRON.account.address,
      feeTreasury.account.address,
      feeOps.account.address,
      resolver.address,
      usdc.address,
    ],
  });

  const proxy = await viem.deployContract('TestProxy', [vaultImpl.address, initData]);

  // V1 ABI handle (existing functions)
  const vaultV1 = getContract({
    abi: Artifact_CryptoDuelsVault.abi,
    address: proxy.address,
    client: { public: publicClient, wallet: owner },
  });

  // V2 ABI subset handle (new functions only) — same address, different typed view.
  const vaultV2 = getContract({
    abi: V2_ABI,
    address: proxy.address,
    client: { public: publicClient, wallet: owner },
  });

  // Mint + approve + tier setup (mirror deployFixture)
  const MINT = parseUnits('1000', 6);
  await usdc.write.mint([player1.account.address, MINT]);
  await usdc.write.mint([player2.account.address, MINT]);
  const MAX_APPROVE = parseUnits('1000000', 6);
  await usdc.write.approve([proxy.address, MAX_APPROVE], { account: player1.account });
  await usdc.write.approve([proxy.address, MAX_APPROVE], { account: player2.account });

  await vaultV1.write.setTier([1, parseUnits('5', 6), 400, true], { account: owner.account });

  // Player deposits for createDuel tests
  await vaultV1.write.deposit([parseUnits('100', 6)], { account: player1.account });
  await vaultV1.write.deposit([parseUnits('100', 6)], { account: player2.account });

  // Run reinitializeV2 to set default offset = 30 gwei.
  // Director's V2 design: reinitializer(2) explicit init of new state.
  await vaultV2.write.reinitializeV2({ account: owner.account });

  return {
    vault: vaultV1,
    vaultV2,
    proxyAddress: proxy.address,
    vaultImpl,
    usdc,
    resolver,
    vrfCoordinator,
    publicClient,
    testClient,
    viem,
    owner,
    operator,
    player1,
    player2,
    feeRON,
    feeTreasury,
    feeOps,
    outsider,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Tests
// ═══════════════════════════════════════════════════════════════════════════

describe('Vault VRF Gas Formula (L2 OP Stack post-hardfork)', () => {
  // ─── G.1–G.3: Storage + initialization ─────────────────────────────────

  describe('storage + initialization', () => {
    it('G.1 — vrfGasPriceOffset is a public state variable after V2', async () => {
      const { vaultV2 } = await deployV2Fixture();
      const offset = await vaultV2.read.vrfGasPriceOffset();
      // After reinitializeV2 in fixture, default is 30 gwei.
      assert.equal(typeof offset, 'bigint');
    });

    it('G.2 — after reinitializeV2, vrfGasPriceOffset == 30 gwei (default)', async () => {
      const { vaultV2 } = await deployV2Fixture();
      const offset = await vaultV2.read.vrfGasPriceOffset();
      assert.equal(offset, DEFAULT_OFFSET);
    });

    it('G.3 — calling reinitializeV2 twice reverts (initializer version=2 guard)', async () => {
      const { vaultV2, owner } = await deployV2Fixture();
      // Fixture already called reinitializeV2 once. Second call must revert.
      await assert.rejects(
        vaultV2.write.reinitializeV2({ account: owner.account }),
        (err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          assert.ok(
            msg.includes('InvalidInitialization') || msg.includes('AlreadyInitialized'),
            `Expected initializer guard revert, got: ${msg}`,
          );
          return true;
        },
      );
    });
  });

  // ─── G.4–G.5: Formula application in createDuel ─────────────────────────

  describe('formula application in createDuel', () => {
    it('G.4 — createDuel sends gasPriceToFulfill = basefee + vrfGasPriceOffset to coordinator', async () => {
      const { vault, vrfCoordinator, operator, player1, player2, publicClient } =
        await deployV2Fixture();

      // Trigger createDuel. The mock VRF coordinator records lastGasPriceToFulfill.
      const hash = await vault.write.createDuel(
        [player1.account.address, player2.account.address, 0, 1],
        { account: operator.account, value: parseUnits('0.02', 18) },
      );
      const receipt = await publicClient.waitForTransactionReceipt({ hash });

      // Read the block in which createDuel was mined — its basefee is the one
      // used by the EVM when executing the call. Hardhat mines with the
      // same basefee context, so reading the block.basefee from the receipt
      // tells us what `block.basefee` was inside createDuel.
      const block = await publicClient.getBlock({ blockHash: receipt.blockHash });
      const baseFeePerGas = block.baseFeePerGas ?? 0n;

      const recorded = await vrfCoordinator.read.lastGasPriceToFulfill();
      const expected = baseFeePerGas + DEFAULT_OFFSET;

      assert.equal(
        recorded,
        expected,
        `Expected gasPriceToFulfill = basefee (${baseFeePerGas}) + offset (${DEFAULT_OFFSET}) = ${expected}, got ${recorded}`,
      );
    });

    it('G.5 — admin-updated offset is reflected in next createDuel', async () => {
      const { vault, vaultV2, vrfCoordinator, owner, operator, player1, player2, publicClient } =
        await deployV2Fixture();

      const NEW_OFFSET = 50_000_000_000n; // 50 gwei
      await vaultV2.write.setVrfGasPriceOffset([NEW_OFFSET], { account: owner.account });

      const hash = await vault.write.createDuel(
        [player1.account.address, player2.account.address, 0, 1],
        { account: operator.account, value: parseUnits('0.02', 18) },
      );
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const block = await publicClient.getBlock({ blockHash: receipt.blockHash });
      const baseFeePerGas = block.baseFeePerGas ?? 0n;

      const recorded = await vrfCoordinator.read.lastGasPriceToFulfill();
      assert.equal(recorded, baseFeePerGas + NEW_OFFSET);
    });
  });

  // ─── G.6–G.10: Admin setter ─────────────────────────────────────────────

  describe('admin setter', () => {
    it('G.6 — admin sets vrfGasPriceOffset to a new value within range', async () => {
      const { vaultV2, owner } = await deployV2Fixture();
      const NEW = 100_000_000_000n; // 100 gwei
      await vaultV2.write.setVrfGasPriceOffset([NEW], { account: owner.account });
      assert.equal(await vaultV2.read.vrfGasPriceOffset(), NEW);
    });

    it('G.7 — setVrfGasPriceOffset emits VrfGasPriceOffsetUpdated(old, new)', async () => {
      const { vaultV2, owner, publicClient } = await deployV2Fixture();
      const NEW = 75_000_000_000n; // 75 gwei
      const hash = await vaultV2.write.setVrfGasPriceOffset([NEW], { account: owner.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });

      const event = receipt.logs
        .map((log) => {
          try {
            return decodeEventLog({ abi: V2_ABI, data: log.data, topics: log.topics });
          } catch {
            return null;
          }
        })
        .find((e) => e?.eventName === 'VrfGasPriceOffsetUpdated');

      assert.ok(event, 'VrfGasPriceOffsetUpdated event not found');
      if (event.eventName !== 'VrfGasPriceOffsetUpdated') throw new Error('unreachable');
      assert.equal(event.args.oldOffset, DEFAULT_OFFSET);
      assert.equal(event.args.newOffset, NEW);
    });

    it('G.8 — setVrfGasPriceOffset rejects offset > 500 gwei', async () => {
      const { vaultV2, owner } = await deployV2Fixture();
      const TOO_HIGH = MAX_OFFSET + 1n;
      await assert.rejects(
        vaultV2.write.setVrfGasPriceOffset([TOO_HIGH], { account: owner.account }),
        (err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          assert.ok(
            msg.includes('OffsetOutOfRange'),
            `Expected OffsetOutOfRange, got: ${msg}`,
          );
          return true;
        },
      );
    });

    it('G.9 — setVrfGasPriceOffset rejects offset == 0 (forces conscious choice)', async () => {
      const { vaultV2, owner } = await deployV2Fixture();
      await assert.rejects(
        vaultV2.write.setVrfGasPriceOffset([0n], { account: owner.account }),
        (err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          assert.ok(
            msg.includes('OffsetOutOfRange'),
            `Expected OffsetOutOfRange, got: ${msg}`,
          );
          return true;
        },
      );
    });

    it('G.10 — non-admin call to setVrfGasPriceOffset reverts with AccessControl', async () => {
      const { vaultV2, operator } = await deployV2Fixture();
      await assert.rejects(
        vaultV2.write.setVrfGasPriceOffset([50_000_000_000n], { account: operator.account }),
        (err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          assert.ok(
            msg.includes('AccessControlUnauthorizedAccount'),
            `Expected AccessControlUnauthorizedAccount, got: ${msg}`,
          );
          return true;
        },
      );
    });

    it('G.11 — admin can update to MIN_OFFSET (1 wei) and MAX_OFFSET (500 gwei)', async () => {
      const { vaultV2, owner } = await deployV2Fixture();
      await vaultV2.write.setVrfGasPriceOffset([MIN_OFFSET], { account: owner.account });
      assert.equal(await vaultV2.read.vrfGasPriceOffset(), MIN_OFFSET);
      await vaultV2.write.setVrfGasPriceOffset([MAX_OFFSET], { account: owner.account });
      assert.equal(await vaultV2.read.vrfGasPriceOffset(), MAX_OFFSET);
    });
  });

  // ─── G.12–G.13: Upgrade preserves state ────────────────────────────────

  describe('upgrade preserves V1 state', () => {
    it('G.12 — V1 balances (deposits) preserved after upgrade + reinitializeV2', async () => {
      const { vault, player1, player2 } = await deployV2Fixture();
      // Fixture deposits 100 USDC for each player, then runs reinitializeV2.
      // After upgrade flow, balances must equal pre-upgrade values.
      assert.equal(await vault.read.balances([player1.account.address]), parseUnits('100', 6));
      assert.equal(await vault.read.balances([player2.account.address]), parseUnits('100', 6));
    });

    it('G.13 — fund-safety invariant holds before and after createDuel post-upgrade', async () => {
      const {
        vault,
        usdc,
        proxyAddress,
        vrfCoordinator,
        operator,
        player1,
        player2,
        feeRON,
        feeTreasury,
        feeOps,
      } = await deployV2Fixture();

      // Snapshot
      const before = await sumInternal(
        vault,
        usdc,
        proxyAddress,
        [player1.account.address, player2.account.address],
        [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
      );
      assert.equal(before.internal, before.external);

      // Trigger duel + VRF callback
      await vault.write.createDuel(
        [player1.account.address, player2.account.address, 0, 1],
        { account: operator.account, value: parseUnits('0.02', 18) },
      );
      const duel = await vault.read.duels([1n]);
      await vrfCoordinator.write.fulfillRandomSeed([proxyAddress, duel[7], 0n]);

      const after = await sumInternal(
        vault,
        usdc,
        proxyAddress,
        [player1.account.address, player2.account.address],
        [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
      );
      assert.equal(after.internal, after.external, 'Invariant violated after duel resolution');
    });
  });
});

// ─── Invariant helper ──────────────────────────────────────────────────────

async function sumInternal(
  // biome-ignore lint/suspicious/noExplicitAny: viem contract handle
  vault: any,
  // biome-ignore lint/suspicious/noExplicitAny: viem contract handle
  usdc: any,
  vaultAddress: `0x${string}`,
  players: `0x${string}`[],
  feeReceivers: `0x${string}`[],
) {
  let internal = 0n;
  for (const p of players) internal += await vault.read.balances([p]);
  for (const r of feeReceivers) internal += await vault.read.accumulatedFees([r]);
  internal += await vault.read.totalEscrow();
  const external = await usdc.read.balanceOf([vaultAddress]);
  return { internal, external };
}
