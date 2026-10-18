import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { encodeFunctionData, zeroAddress } from 'viem';
import { INITIALIZE_ABI } from '../helpers/fixtures.js';

/**
 * Security: initialize() zero-address guards — every parameter is validated.
 *
 * Each test deploys a fresh proxy and attempts initialization with exactly one
 * zero-address parameter. The contract MUST revert with ZeroAddress() for each.
 * Also tests double-initialization protection.
 */

/** Deploy impl + resolver + usdc but do NOT initialize (bare proxy). */
async function deployUninitializedProxy() {
  const { viem } = await network.create();
  const [owner, operator, feeRON, feeTreasury, feeOps] = await viem.getWalletClients();

  const usdc = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);
  const vrfCoordinator = await viem.deployContract('MockVRFCoordinator');
  const resolver = await viem.deployContract('GameResolver');
  const vaultImpl = await viem.deployContract('CryptoDuelsVault', [vrfCoordinator.address]);

  // Valid addresses for all parameters
  const validArgs = [
    owner.account.address,
    operator.account.address,
    feeRON.account.address,
    feeTreasury.account.address,
    feeOps.account.address,
    resolver.address,
    usdc.address,
  ] as const;

  return { viem, vaultImpl, validArgs, owner };
}

/** Deploy proxy with one zero-address override and expect ZeroAddress revert. */
async function expectZeroAddressRevert(paramIndex: number, paramName: string) {
  const { viem, vaultImpl, validArgs } = await deployUninitializedProxy();

  // Override one parameter with zero address
  type InitArgs = [
    `0x${string}`,
    `0x${string}`,
    `0x${string}`,
    `0x${string}`,
    `0x${string}`,
    `0x${string}`,
    `0x${string}`,
  ];
  const args: InitArgs = [...validArgs];
  args[paramIndex] = zeroAddress;

  const initData = encodeFunctionData({
    abi: INITIALIZE_ABI,
    functionName: 'initialize',
    args: args,
  });

  await assert.rejects(
    viem.deployContract('TestProxy', [vaultImpl.address, initData]),
    (err: unknown) => {
      assert.ok(
        (err as Error).message.includes('ZeroAddress'),
        `${paramName}: Expected ZeroAddress, got: ${(err as Error).message}`,
      );
      return true;
    },
  );
}

describe('Security: Initialize Zero-Address Guards', () => {
  it('reverts when _owner is address(0)', async () => {
    await expectZeroAddressRevert(0, '_owner');
  });

  it('reverts when _operator is address(0)', async () => {
    await expectZeroAddressRevert(1, '_operator');
  });

  it('reverts when _feeRON is address(0)', async () => {
    await expectZeroAddressRevert(2, '_feeRON');
  });

  it('reverts when _feeTreasury is address(0)', async () => {
    await expectZeroAddressRevert(3, '_feeTreasury');
  });

  it('reverts when _feeOps is address(0)', async () => {
    await expectZeroAddressRevert(4, '_feeOps');
  });

  it('reverts when _gameResolver is address(0)', async () => {
    await expectZeroAddressRevert(5, '_gameResolver');
  });

  it('reverts when _usdc is address(0)', async () => {
    await expectZeroAddressRevert(6, '_usdc');
  });

  it('reverts on double-initialization with InvalidInitialization', async () => {
    const { viem, vaultImpl, validArgs, owner } = await deployUninitializedProxy();

    // First init — success
    const initData = encodeFunctionData({
      abi: INITIALIZE_ABI,
      functionName: 'initialize',
      args: validArgs,
    });
    const proxy = await viem.deployContract('TestProxy', [vaultImpl.address, initData]);
    const vault = await viem.getContractAt('CryptoDuelsVault', proxy.address);

    // Second init — must revert
    await assert.rejects(
      vault.write.initialize([...validArgs], { account: owner.account }),
      (err: unknown) => {
        // viaIR drops the OZ error name from the simulation payload; the revert is the contract.
        const message = (err as Error).message;
        assert.ok(
          message.includes('InvalidInitialization') ||
            message.includes('Missing or invalid parameters'),
          `Expected a double-initialization revert, got: ${message}`,
        );
        return true;
      },
    );
  });
});
