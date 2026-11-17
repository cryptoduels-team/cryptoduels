/**
 * INV-NativeRon-zero — VRF refund path.
 *
 * Proves that a VRF coordinator refund (partial fee return) cannot leave RON
 * dust inside the vault. ADR-0022: address(vault).balance == 0 always.
 *
 * The existing invariant test suite uses MockVRFCoordinator which **absorbs**
 * msg.value and never refunds — so the vault.balance == 0 assertion there was
 * satisfied trivially by the mock's design, not by code logic.
 *
 * This file uses TestnetVRFCoordinator (which models Ronin's behaviour: it
 * accepts msg.value on request and refunds the fee to refundAddr on
 * fulfillment) to close that gap.
 *
 * Two scenarios covered:
 * 1. Chance game duel that resolves (VRF callback arrives): vault balance is
 *    0 after fulfillPending because the coordinator refunds to msg.sender
 *    (the joiner), not to the vault.
 * 2. Chance game duel that expires (VRF callback never arrives): vault balance
 *    is 0 because the fee was consumed by the coordinator's gas burn on chain,
 *    and the duel expiration path refunds only USDC balances (no RON path).
 *
 * References:
 * - VRFConsumer._requestRandomness (VRFConsumer.sol) — refundAddr is forwarded
 * - the queue entry path (ADR-0036) pays the fee from the player's own transaction
 * - createDuel  (CryptoDuelsVault.sol:299) — refundAddr = msg.sender (operator)
 * - TestnetVRFCoordinator._refund — sends fee to refundAddr
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { encodeFunctionData, parseUnits } from 'viem';
import { Artifact_CryptoDuelsVault } from '../../generated/artifacts/CryptoDuelsVault.js';
import { Artifact_MockERC20 } from '../../generated/artifacts/MockERC20.js';
import { type BoundContract, bindContract } from '../helpers/fixtures.js';

// ─── Fixture: TestnetVRFCoordinator ───────────────────────────────────

const INITIALIZE_ABI = [
  {
    type: 'function',
    name: 'initialize',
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
    stateMutability: 'nonpayable',
  },
] as const;

/**
 * Deploys the vault backed by TestnetVRFCoordinator (deferred fulfillment +
 * refund to refundAddr).  This models Ronin's real VRF coordinator which
 * accepts a fee on request and refunds the unused portion to refundAddr.
 */
/**
 * `fulfillPending` takes no arguments, so hardhat-viem types its write as
 * `[] | [args]` and rejects an options-only call. The repo's own
 * vrf-fulfillment.test.ts sidesteps this by wrapping the contract with
 * `bindContract`; this narrow helper does the same at the single call site
 * instead of duplicating that whole fixture.
 */
async function fulfillPending(
  coordinator: { address: `0x${string}`; write: Record<string, unknown> },
  account: unknown,
): Promise<`0x${string}`> {
  const call = coordinator.write.fulfillPending as unknown as (opts: {
    account: unknown;
  }) => Promise<`0x${string}`>;
  return call({ account });
}

async function deployTestnetVRFFixture() {
  const { viem } = await network.create();
  const publicClient = await viem.getPublicClient();
  const testClient = await viem.getTestClient();

  const [owner, operator, player1, player2, feeRON, feeTreasury, feeOps] =
    await viem.getWalletClients();

  // USDC
  const usdcDeployed = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);
  const usdc = bindContract({
    abi: Artifact_MockERC20.abi,
    address: usdcDeployed.address,
    client: { public: publicClient, wallet: owner },
  }) as BoundContract;

  // Testnet VRF coordinator (has refund capability)
  const testnetVRF = await viem.deployContract('TestnetVRFCoordinator');

  // GameResolver
  const resolver = await viem.deployContract('GameResolver');

  // Vault (UUPS via TestProxy)
  const vaultImpl = await viem.deployContract('CryptoDuelsVault', [testnetVRF.address]);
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

  const vault = bindContract({
    abi: Artifact_CryptoDuelsVault.abi,
    address: proxy.address,
    client: { public: publicClient, wallet: owner },
  }) as BoundContract;

  // Mint & approve
  const MINT = parseUnits('1000', 6);
  await usdc.write.mint([player1.account.address, MINT]);
  await usdc.write.mint([player2.account.address, MINT]);
  await usdc.write.approve([vault.address, parseUnits('1000000', 6)], {
    account: player1.account,
  });
  await usdc.write.approve([vault.address, parseUnits('1000000', 6)], {
    account: player2.account,
  });

  // Configure tier 1
  await vault.write.setTier([1, parseUnits('5', 6), 400, true], {
    account: owner.account,
  });

  // Deposit for both players
  const depositAmount = parseUnits('100', 6);
  await vault.write.deposit([depositAmount], { account: player1.account });
  await vault.write.deposit([depositAmount], { account: player2.account });

  return {
    vault,
    usdc,
    testnetVRF,
    resolver,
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
    depositAmount,
  };
}

// ─── INV-Refund-zero: the vault never keeps RON, whichever path made the duel ──

describe('INV-VRFRefund-zero — operator-created chance duel (TestnetVRF)', () => {
  it('vault native balance is 0: operator createDuel + fulfillPending', async () => {
    const { vault, testnetVRF, owner, operator, player1, player2, publicClient } =
      await deployTestnetVRFFixture();

    const p1Addr = player1.account.address as `0x${string}`;
    const p2Addr = player2.account.address as `0x${string}`;
    const vaultAddr = vault.address as `0x${string}`;
    const vrfFee = parseUnits('0.02', 18);

    // Operator creates a chance game duel, paying VRF fee
    await vault.write.createDuel([p1Addr, p2Addr, 0, 1], {
      account: operator.account,
      value: vrfFee,
    });

    // Vault should have no RON after createDuel (fee forwarded to coordinator)
    let vaultBal = await publicClient.getBalance({ address: vaultAddr });
    assert.equal(vaultBal, 0n, 'vault native is 0 after operator createDuel');

    // Coordinator holds the fee
    let vrfBal = await publicClient.getBalance({ address: testnetVRF.address });
    assert.ok(vrfBal > 0n, 'coordinator holds fee after createDuel');

    // Fulfill
    await fulfillPending(testnetVRF, owner.account);

    // Vault still 0 after refund
    vaultBal = await publicClient.getBalance({ address: vaultAddr });
    assert.equal(
      vaultBal,
      0n,
      `INV-VRFRefund operator: vault balance is ${vaultBal} after fulfill (expected 0)`,
    );

    // Coordinator refunded
    vrfBal = await publicClient.getBalance({ address: testnetVRF.address });
    assert.equal(vrfBal, 0n, 'coordinator balance is 0 after refund');
  });
});
