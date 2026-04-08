import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";
import { encodeFunctionData, zeroAddress } from "viem";

/**
 * Security: initialize() zero-address guards — every parameter is validated.
 *
 * Each test deploys a fresh proxy and attempts initialization with exactly one
 * zero-address parameter. The contract MUST revert with ZeroAddress() for each.
 * Also tests double-initialization protection.
 */

const INITIALIZE_ABI = [
  {
    type: "function",
    name: "initialize",
    inputs: [
      { name: "_owner", type: "address" },
      { name: "_operator", type: "address" },
      { name: "_feeRON", type: "address" },
      { name: "_feeTreasury", type: "address" },
      { name: "_feeOps", type: "address" },
      { name: "_gameResolver", type: "address" },
      { name: "_usdc", type: "address" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const;

/** Deploy impl + resolver + usdc but do NOT initialize (bare proxy). */
async function deployUninitializedProxy() {
  const { viem } = await network.connect();
  const [owner, operator, feeRON, feeTreasury, feeOps] =
    await viem.getWalletClients();

  const usdc = await viem.deployContract("MockERC20", ["USDC", "USDC", 6]);
  const vrfCoordinator = await viem.deployContract("MockVRFCoordinator");
  const resolver = await viem.deployContract("GameResolver");
  const vaultImpl = await viem.deployContract("CryptoDuelsVault", [
    vrfCoordinator.address,
  ]);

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
  const args = [...validArgs] as `0x${string}`[];
  args[paramIndex] = zeroAddress;

  const initData = encodeFunctionData({
    abi: INITIALIZE_ABI,
    functionName: "initialize",
    args: args as any,
  });

  await assert.rejects(
    viem.deployContract("TestProxy", [vaultImpl.address, initData]),
    (err: any) => {
      assert.ok(
        err.message.includes("ZeroAddress"),
        `${paramName}: Expected ZeroAddress, got: ${err.message}`
      );
      return true;
    }
  );
}

describe("Security: Initialize Zero-Address Guards", () => {
  it("reverts when _owner is address(0)", async () => {
    await expectZeroAddressRevert(0, "_owner");
  });

  it("reverts when _operator is address(0)", async () => {
    await expectZeroAddressRevert(1, "_operator");
  });

  it("reverts when _feeRON is address(0)", async () => {
    await expectZeroAddressRevert(2, "_feeRON");
  });

  it("reverts when _feeTreasury is address(0)", async () => {
    await expectZeroAddressRevert(3, "_feeTreasury");
  });

  it("reverts when _feeOps is address(0)", async () => {
    await expectZeroAddressRevert(4, "_feeOps");
  });

  it("reverts when _gameResolver is address(0)", async () => {
    await expectZeroAddressRevert(5, "_gameResolver");
  });

  it("reverts when _usdc is address(0)", async () => {
    await expectZeroAddressRevert(6, "_usdc");
  });

  it("reverts on double-initialization with InvalidInitialization", async () => {
    const { viem, vaultImpl, validArgs, owner } =
      await deployUninitializedProxy();

    // First init — success
    const initData = encodeFunctionData({
      abi: INITIALIZE_ABI,
      functionName: "initialize",
      args: validArgs as any,
    });
    const proxy = await viem.deployContract("TestProxy", [
      vaultImpl.address,
      initData,
    ]);
    const vault = await viem.getContractAt("CryptoDuelsVault", proxy.address);

    // Second init — must revert
    await assert.rejects(
      vault.write.initialize([...validArgs], { account: owner.account }),
      (err: any) => {
        assert.ok(
          err.message.includes("InvalidInitialization"),
          `Expected InvalidInitialization, got: ${err.message}`
        );
        return true;
      }
    );
  });
});
