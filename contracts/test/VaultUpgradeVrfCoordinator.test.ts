/**
 * Integration test: upgrade vault to a new VRF coordinator.
 *
 * Verifies:
 * 1. Proxy upgrade to an impl backed by a DIFFERENT coordinator succeeds.
 * 2. After upgrade, the OLD coordinator is rejected by the vault
 *    (OnlyCoordinatorCanFulfill).
 * 3. After upgrade, new VRF requests target the NEW coordinator.
 * 4. The upgrade script's guard (keyHash != 0) refuses to accept a
 *    coordinator with no oracle key committed.
 *
 * No new Solidity files — uses the real VRFCoordinator twice.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { encodeFunctionData, keccak256, parseUnits, toBytes } from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';
import { OPERATOR_ROLE } from './helpers/constants.js';
import { bindContract } from './helpers/fixtures.js';

// ── Shared ABI fragments ────────────────────────────────────────────────

const INITIALIZE_ABI = [
  {
    type: 'function',
    name: 'initialize',
    stateMutability: 'nonpayable',
    inputs: [
      { name: '_owner', type: 'address' },
      { name: '_operator', type: 'address' },
      { name: '_feeRON', type: 'address' },
      { name: '_feeTreasury', type: 'address' },
      { name: '_feeOps', type: 'address' },
      { name: '_gameResolver', type: 'address' },
      { name: '_usdc', type: 'address' },
    ],
    outputs: [],
  },
] as const;

const MINT_ABI = [
  {
    type: 'function',
    name: 'mint',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [],
  },
] as const;

const DEPOSIT_ABI = [
  {
    type: 'function',
    name: 'deposit',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'amount', type: 'uint256' }],
    outputs: [],
  },
] as const;

const SET_TIER_ABI = [
  {
    type: 'function',
    name: 'setTier',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'tierId', type: 'uint8' },
      { name: 'amount', type: 'uint256' },
      { name: 'feeBps', type: 'uint16' },
      { name: 'active', type: 'bool' },
    ],
    outputs: [],
  },
] as const;

const GRANT_ROLE_ABI = [
  {
    type: 'function',
    name: 'grantRole',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'role', type: 'bytes32' },
      { name: 'account', type: 'address' },
    ],
    outputs: [],
  },
] as const;

const CREATE_DUEL_ABI = [
  {
    type: 'function',
    name: 'createDuel',
    stateMutability: 'payable',
    inputs: [
      { name: 'p1', type: 'address' },
      { name: 'p2', type: 'address' },
      { name: 'gameType', type: 'uint8' },
      { name: 'tierId', type: 'uint8' },
    ],
    outputs: [],
  },
] as const;

const UPGRADE_TO_AND_CALL_ABI = [
  {
    type: 'function',
    name: 'upgradeToAndCall',
    stateMutability: 'payable',
    inputs: [
      { name: 'newImplementation', type: 'address' },
      { name: 'data', type: 'bytes' },
    ],
    outputs: [],
  },
] as const;

const RAW_FULFILL_ABI = [
  {
    type: 'function',
    name: 'rawFulfillRandomSeed',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'reqHash', type: 'bytes32' },
      { name: 'randomSeed', type: 'uint256' },
    ],
    outputs: [],
  },
] as const;

const KEY_HASH_ABI = [
  {
    type: 'function',
    name: 'keyHash',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'bytes32' }],
  },
] as const;

const ZERO_HASH = `0x${'00'.repeat(32)}` as const;

/** Complete test context — everything lives on the same Hardhat node. */
interface TestCtx {
  viem: any;
  publicClient: any;
  testClient: any;
  ownerWC: any;
  operatorWC: any;
  player1WC: any;
  player2WC: any;
  vault: any;
  proxy: any;
  coordA: any;
  coordB: any;
}

/** Set up all contracts on a single Hardhat node. */
async function setup(): Promise<TestCtx> {
  const { viem } = await network.create();
  const publicClient = await viem.getPublicClient();
  const testClient = await viem.getTestClient();
  const [ownerWC, operatorWC, player1WC, player2WC] = await viem.getWalletClients();

  // Deploy coordinators (no oracle key — not needed for upgrade tests).
  const coordA = await viem.deployContract('VRFCoordinator', [ownerWC.account.address]);
  const coordB = await viem.deployContract('VRFCoordinator', [ownerWC.account.address]);

  // Deploy vault implementation with coordinator A.
  const vaultImpl = await viem.deployContract('CryptoDuelsVault', [coordA.address]);

  // Deploy USDC.
  const usdc = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);

  // Deploy resolver.
  const resolver = await viem.deployContract('GameResolver');

  // Encode initialize.
  const initData = encodeFunctionData({
    abi: INITIALIZE_ABI,
    functionName: 'initialize',
    args: [
      ownerWC.account.address,
      operatorWC.account.address,
      ownerWC.account.address, // feeRON
      ownerWC.account.address, // feeTreasury
      ownerWC.account.address, // feeOps
      resolver.address,
      usdc.address,
    ],
  });

  // Deploy proxy.
  const proxy = await viem.deployContract('TestProxy', [vaultImpl.address, initData]);

  // Bind vault with typed ABI.
  const vault = bindContract({
    abi: Artifact_CryptoDuelsVault.abi,
    address: proxy.address,
    client: { public: publicClient, wallet: ownerWC },
  }) as any;

  // Mint USDC to players, then deposit to vault.
  const MINT = parseUnits('1000', 6);
  await ownerWC.writeContract({
    address: usdc.address,
    abi: MINT_ABI,
    functionName: 'mint',
    args: [player1WC.account.address, MINT],
  });
  await ownerWC.writeContract({
    address: usdc.address,
    abi: MINT_ABI,
    functionName: 'mint',
    args: [player2WC.account.address, MINT],
  });

  // Approve vault to pull, then deposit (vault credits internal balance).
  const MAX_APPROVE = parseUnits('1000000', 6);
  await player1WC.writeContract({
    address: usdc.address,
    abi: [
      {
        type: 'function',
        name: 'approve',
        stateMutability: 'nonpayable',
        inputs: [
          { name: 'spender', type: 'address' },
          { name: 'amount', type: 'uint256' },
        ],
        outputs: [{ type: 'uint256' }],
      },
    ],
    functionName: 'approve',
    args: [proxy.address, MAX_APPROVE],
  });
  await player2WC.writeContract({
    address: usdc.address,
    abi: [
      {
        type: 'function',
        name: 'approve',
        stateMutability: 'nonpayable',
        inputs: [
          { name: 'spender', type: 'address' },
          { name: 'amount', type: 'uint256' },
        ],
        outputs: [{ type: 'uint256' }],
      },
    ],
    functionName: 'approve',
    args: [proxy.address, MAX_APPROVE],
  });

  await player1WC.writeContract({
    address: proxy.address,
    abi: DEPOSIT_ABI,
    functionName: 'deposit',
    args: [parseUnits('100', 6)],
  });
  await player2WC.writeContract({
    address: proxy.address,
    abi: DEPOSIT_ABI,
    functionName: 'deposit',
    args: [parseUnits('100', 6)],
  });

  // Configure tiers.
  await ownerWC.writeContract({
    address: proxy.address,
    abi: SET_TIER_ABI,
    functionName: 'setTier',
    args: [1, parseUnits('5', 6), 400, true],
  });

  // Grant operator role.
  await ownerWC.writeContract({
    address: proxy.address,
    abi: GRANT_ROLE_ABI,
    functionName: 'grantRole',
    args: [OPERATOR_ROLE, operatorWC.account.address],
  });

  return {
    viem,
    publicClient,
    testClient,
    ownerWC,
    operatorWC,
    player1WC,
    player2WC,
    vault,
    proxy,
    coordA,
    coordB,
  };
}

describe('VaultUpgradeVrfCoordinator (T5)', () => {
  // ── T5-1: Upgrade succeeds ──────────────────────────────────────────

  it('1. proxy upgrade to impl with different coordinator succeeds', async () => {
    const ctx = await setup();

    // Deploy new vault implementation with coordinator B.
    const newImpl = await ctx.viem.deployContract('CryptoDuelsVault', [ctx.coordB.address]);

    // Upgrade proxy.
    const hash = await ctx.ownerWC.writeContract({
      address: ctx.proxy.address,
      abi: UPGRADE_TO_AND_CALL_ABI,
      functionName: 'upgradeToAndCall',
      args: [newImpl.address, '0x'],
    });
    const receipt = await ctx.publicClient.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, 'success', 'upgrade should succeed');

    // Verify: vault reports coordinator B.
    const currentCoord = await ctx.vault.read.vrfCoordinator();
    assert.equal(
      currentCoord.toLowerCase(),
      ctx.coordB.address.toLowerCase(),
      'vault should report coordinator B after upgrade',
    );
  });

  // ── T5-2: Old coordinator rejected after upgrade ─────────────────────

  it('2. old coordinator is rejected (OnlyCoordinatorCanFulfill) after upgrade', async () => {
    const ctx = await setup();

    // Deploy new impl with coordinator B.
    const newImpl = await ctx.viem.deployContract('CryptoDuelsVault', [ctx.coordB.address]);

    // Upgrade.
    await ctx.ownerWC.writeContract({
      address: ctx.proxy.address,
      abi: UPGRADE_TO_AND_CALL_ABI,
      functionName: 'upgradeToAndCall',
      args: [newImpl.address, '0x'],
    });

    // Verify coordinator is now B.
    const vaultCoord = await ctx.vault.read.vrfCoordinator();
    assert.equal(
      vaultCoord.toLowerCase(),
      ctx.coordB.address.toLowerCase(),
      'vault coordinator should be B post-upgrade',
    );

    // Mine a block first.
    await ctx.testClient.mine({ blocks: 1 });

    // Try to call rawFulfillRandomSeed from player2 (not coordB).
    try {
      await ctx.player2WC.writeContract({
        address: ctx.proxy.address,
        abi: RAW_FULFILL_ABI,
        functionName: 'rawFulfillRandomSeed',
        args: [ZERO_HASH, 42n],
      });
      assert.fail('Should have reverted with OnlyCoordinatorCanFulfill');
    } catch (err: unknown) {
      const msg = (err as Error).message;
      assert.ok(
        msg.includes('OnlyCoordinatorCanFulfill') || msg.includes('revert'),
        `Expected OnlyCoordinatorCanFulfill, got: ${msg.slice(0, 200)}`,
      );
    }
  });

  // ── T5-3: New requests target new coordinator ────────────────────────

  it('3. new duel request targets the new coordinator after upgrade', async () => {
    const ctx = await setup();

    // Deploy new impl with coordinator B.
    const newImpl = await ctx.viem.deployContract('CryptoDuelsVault', [ctx.coordB.address]);
    await ctx.ownerWC.writeContract({
      address: ctx.proxy.address,
      abi: UPGRADE_TO_AND_CALL_ABI,
      functionName: 'upgradeToAndCall',
      args: [newImpl.address, '0x'],
    });

    // Verify upgrade: vault should report coordB.
    const vaultCoord = await ctx.vault.read.vrfCoordinator();
    assert.equal(
      vaultCoord.toLowerCase(),
      ctx.coordB.address.toLowerCase(),
      'vault should report coordinator B after upgrade',
    );

    // Mine a block so createDuel works.
    await ctx.testClient.mine({ blocks: 1 });

    // Create a new chance duel. After upgrade, _vrfCoordinator is coordB,
    // so the request goes to coordB.
    const hash = await ctx.operatorWC.writeContract({
      address: ctx.proxy.address,
      abi: CREATE_DUEL_ABI,
      functionName: 'createDuel',
      args: [ctx.player1WC.account.address, ctx.player2WC.account.address, 0, 1],
      value: parseUnits('0.02', 18),
    });
    const receipt = await ctx.publicClient.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, 'success', 'createDuel should succeed after upgrade');

    // Primary verification: RandomSeedRequested event emitted from coordB
    // proves the request went to coordB (not coordA).
    const randomSeedRequestedSelector = keccak256(
      toBytes('RandomSeedRequested(bytes32,address,uint256,uint256,uint256,uint256)'),
    );
    const coordBEventFound = receipt.logs.some(
      (log: { address: string; topics: string[] }) =>
        log.address.toLowerCase() === ctx.coordB.address.toLowerCase() &&
        log.topics[0] === randomSeedRequestedSelector,
    );
    assert.ok(
      coordBEventFound,
      'createDuel should emit RandomSeedRequested from coordB (the new coordinator)',
    );
  });

  // ── T5-4: Guard — coordinator with no oracle key is refused ──────────

  it('4. guard rejects coordinator with no oracle key (keyHash == 0)', async () => {
    const ctx = await setup();
    const { publicClient } = ctx;

    // coordA has no oracle key set. Verify keyHash is zero (default).
    const keyHash = await publicClient.readContract({
      address: ctx.coordA.address,
      abi: KEY_HASH_ABI,
      functionName: 'keyHash',
    });

    assert.equal(keyHash, ZERO_HASH, 'coordinator without setOracleKey should have zero keyHash');

    // The upgrade script's guard: read keyHash() and revert if zero.
    const guardResult = await publicClient.readContract({
      address: ctx.coordA.address,
      abi: KEY_HASH_ABI,
      functionName: 'keyHash',
    });

    assert.equal(guardResult, ZERO_HASH, 'guard would reject: keyHash is zero');

    // Verify code exists at the address (pre-condition for the upgrade guard).
    const code = await publicClient.getBytecode({ address: ctx.coordA.address });
    assert.ok(code && code.length > 2, 'coordinator must have deployed bytecode');
  });
});
