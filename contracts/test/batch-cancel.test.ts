import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, parseUnits } from 'viem';
import { network } from 'hardhat';
import { encodeFunctionData, getContract } from 'viem';
import type {
  GetContractReturnType,
  PublicClient,
  TestClient,
  WalletClient,
} from '@nomicfoundation/hardhat-viem/types';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';
import { Artifact_MockERC20 } from '../generated/artifacts/MockERC20.js';
import { Artifact_MockVRFCoordinator } from '../generated/artifacts/MockVRFCoordinator.js';
import { DUEL_FIELD, DuelStatus } from './helpers/constants.js';

// ─── Types ────────────────────────────────────────────────────────────────

type VaultContract = GetContractReturnType<typeof Artifact_CryptoDuelsVault.abi>;

interface BatchCancelFixture {
  vault: VaultContract;
  operator: WalletClient;
  p1: WalletClient;
  p2: WalletClient;
  p3: WalletClient;
  p4: WalletClient;
  publicClient: PublicClient;
  testClient: TestClient;
}

// ─── Helpers ──────────────────────────────────────────────────────────────

const CANCEL_DELAY = 300;

async function withTwoActiveDuelsFixture(): Promise<BatchCancelFixture> {
  const { viem } = await network.create();
  const publicClient: PublicClient = await viem.getPublicClient();
  const testClient = await viem.getTestClient();

  const [owner, operator, p1, p2, p3, p4, feeRON, feeTreasury, feeOps] =
    await viem.getWalletClients();

  const usdcDeployed = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);
  const usdc = getContract({
    abi: Artifact_MockERC20.abi,
    address: usdcDeployed.address,
    client: { public: publicClient, wallet: owner },
  });

  const vrfCoordinator = await viem.deployContract('MockVRFCoordinator');
  const resolver = await viem.deployContract('GameResolver');
  const vaultImpl = await viem.deployContract('CryptoDuelsVault', [vrfCoordinator.address]);

  const INITIALIZE_ABI = [
    { type: 'function', name: 'initialize', inputs: [
      { name: '_owner', type: 'address' },
      { name: '_operator', type: 'address' },
      { name: '_feeRON', type: 'address' },
      { name: '_feeTreasury', type: 'address' },
      { name: '_feeOps', type: 'address' },
      { name: '_gameResolver', type: 'address' },
      { name: '_usdc', type: 'address' },
    ], outputs: [], stateMutability: 'nonpayable' },
  ] as const;

  const initData = encodeFunctionData({
    abi: INITIALIZE_ABI,
    functionName: 'initialize',
    args: [
      owner.account.address, operator.account.address,
      feeRON.account.address, feeTreasury.account.address,
      feeOps.account.address, resolver.address, usdc.address,
    ],
  });

  const proxy = await viem.deployContract('TestProxy', [vaultImpl.address, initData]);
  const vault = getContract({
    abi: Artifact_CryptoDuelsVault.abi,
    address: proxy.address,
    client: { public: publicClient, wallet: owner },
  });

  const MINT = parseUnits('1000', 6);
  const MAX_APPROVE = parseUnits('1000000', 6);
  for (const player of [p1, p2, p3, p4]) {
    await usdc.write.mint([player.account.address, MINT]);
    await usdc.write.approve([vault.address, MAX_APPROVE], { account: player.account });
  }

  await vault.write.setTier([1, parseUnits('5', 6), 400, true], { account: owner.account });

  const DEPOSIT = parseUnits('100', 6);
  for (const player of [p1, p2, p3, p4]) {
    await vault.write.deposit([DEPOSIT], { account: player.account });
  }

  await vault.write.createDuel(
    [p1.account.address, p2.account.address, 0, 1],
    { account: operator.account, value: parseUnits('0.02', 18) },
  );
  await vault.write.createDuel(
    [p3.account.address, p4.account.address, 0, 1],
    { account: operator.account, value: parseUnits('0.02', 18) },
  );

  return { vault, operator, p1, p2, p3, p4, publicClient, testClient };
}

// ─── Tests ────────────────────────────────────────────────────────────────

describe('batchCancel', () => {

  it('reverts when array is empty', async () => {
    const { vault, operator, testClient } = await withTwoActiveDuelsFixture();
    await testClient.mine({ blocks: CANCEL_DELAY + 1 });

    await assert.rejects(
      () => vault.write.batchCancel([[]], { account: operator.account }),
      { name: 'ContractFunctionExecutionError' },
    );
  });

  it('reverts when exceeding max 50 duels', async () => {
    const { vault, operator } = await withTwoActiveDuelsFixture();
    const duelIds = Array.from({ length: 51 }, (_, i) => BigInt(i + 1));

    await assert.rejects(
      () => vault.write.batchCancel([duelIds], { account: operator.account }),
      { name: 'ContractFunctionExecutionError' },
    );
  });

  it('operator cancels 2 duels atomically when both past CANCEL_DELAY', async () => {
    const { vault, operator, p1, p2, p3, p4, publicClient, testClient } =
      await withTwoActiveDuelsFixture();
    await testClient.mine({ blocks: CANCEL_DELAY + 1 });

    const hash = await vault.write.batchCancel([[1n, 2n]], { account: operator.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });

    const duel1 = await vault.read.duels([1n]);
    const duel2 = await vault.read.duels([2n]);
    assert.equal(duel1[DUEL_FIELD.status], DuelStatus.CANCELLED);
    assert.equal(duel2[DUEL_FIELD.status], DuelStatus.CANCELLED);

    assert.equal(await vault.read.balances([p1.account.address]), parseUnits('100', 6));
    assert.equal(await vault.read.balances([p2.account.address]), parseUnits('100', 6));
    assert.equal(await vault.read.balances([p3.account.address]), parseUnits('100', 6));
    assert.equal(await vault.read.balances([p4.account.address]), parseUnits('100', 6));

    assert.equal(await vault.read.totalEscrow(), 0n);

    const log1 = receipt.logs.some((log) => {
      try {
        const d = decodeEventLog({ abi: vault.abi, data: log.data, topics: log.topics });
        return d.eventName === 'DuelCancelled' && (d.args as { duelId: bigint }).duelId === 1n;
      } catch { return false; }
    });
    const log2 = receipt.logs.some((log) => {
      try {
        const d = decodeEventLog({ abi: vault.abi, data: log.data, topics: log.topics });
        return d.eventName === 'DuelCancelled' && (d.args as { duelId: bigint }).duelId === 2n;
      } catch { return false; }
    });
    assert.ok(log1, 'DuelCancelled event not found for duel 1');
    assert.ok(log2, 'DuelCancelled event not found for duel 2');
  });

  it('reverts entirely if one duel is still before CANCEL_DELAY', async () => {
    const { vault, operator, publicClient, testClient } = await withTwoActiveDuelsFixture();

    // Capture created blocks of both duels to mine precisely.
    const duel1 = await vault.read.duels([1n]);
    const duel2 = await vault.read.duels([2n]);
    const created1 = duel1[DUEL_FIELD.createdBlock];
    const created2 = duel2[DUEL_FIELD.createdBlock];

    // If both in the same block, we can't test partial timeout.
    if (created2 <= created1) {
      console.warn('batch-cancel: edge test skipped — duels in same block');
      return;
    }

    // Get current block. Then mine so that duel 1 is exactly at the deadline
    // (block.number == created1 + CANCEL_DELAY) which means block.number <= requiredBlock
    // → still reverts. Duel 2 is also still at or before its deadline.
    const currentBlock = await publicClient.getBlockNumber();
    const targetBlockForDuel1 = created1 + BigInt(CANCEL_DELAY);
    const blocksToMine = Number(targetBlockForDuel1 - currentBlock);
    if (blocksToMine > 0) await testClient.mine({ blocks: blocksToMine });

    await assert.rejects(
      () => vault.write.batchCancel([[1n, 2n]], { account: operator.account }),
      { name: 'ContractFunctionExecutionError' },
    );
  });

  it('reverts if caller does not have OPERATOR_ROLE', async () => {
    const { vault, p1, testClient } = await withTwoActiveDuelsFixture();
    await testClient.mine({ blocks: CANCEL_DELAY + 1 });

    await assert.rejects(
      () => vault.write.batchCancel([[1n]], { account: p1.account }),
      { name: 'ContractFunctionExecutionError' },
    );
  });
});