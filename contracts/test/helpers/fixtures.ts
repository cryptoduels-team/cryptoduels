import { network } from "hardhat";
import { parseUnits, encodeFunctionData, type PublicClient } from "viem";

// ABI fragment for initialize
export const INITIALIZE_ABI = [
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

/**
 * Shared test fixture: deploys all contracts behind ERC1967 proxy,
 * mints USDC, configures tiers.
 */
export async function deployFixture() {
  const { viem } = await network.connect();
  const publicClient: PublicClient = await viem.getPublicClient();
  const testClient = await viem.getTestClient();

  const [
    owner,
    operator,
    player1,
    player2,
    feeRON,
    feeTreasury,
    feeOps,
    outsider,
  ] = await viem.getWalletClients();

  // Deploy mock USDC (6 decimals)
  const usdc = await viem.deployContract("MockERC20", ["USDC", "USDC", 6]);

  // Deploy mock VRF coordinator
  const vrfCoordinator = await viem.deployContract("MockVRFCoordinator");

  // Deploy GameResolver
  const resolver = await viem.deployContract("GameResolver");

  // Deploy CryptoDuelsVault implementation
  const vaultImpl = await viem.deployContract("CryptoDuelsVault", [
    vrfCoordinator.address,
  ]);

  // Encode initialize call
  const initData = encodeFunctionData({
    abi: INITIALIZE_ABI,
    functionName: "initialize",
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

  // Deploy TestProxy pointing to vault implementation
  const proxy = await viem.deployContract("TestProxy", [
    vaultImpl.address,
    initData,
  ]);

  // Get vault contract at proxy address
  const vault = await viem.getContractAt("CryptoDuelsVault", proxy.address);

  // Mint USDC to players
  const MINT_AMOUNT = parseUnits("1000", 6);
  await usdc.write.mint([player1.account.address, MINT_AMOUNT]);
  await usdc.write.mint([player2.account.address, MINT_AMOUNT]);

  // Approve vault for both players
  const MAX_APPROVE = parseUnits("1000000", 6);
  await usdc.write.approve([vault.address, MAX_APPROVE], {
    account: player1.account,
  });
  await usdc.write.approve([vault.address, MAX_APPROVE], {
    account: player2.account,
  });

  // Configure tiers
  await vault.write.setTier([1, parseUnits("5", 6), 400, true], {
    account: owner.account,
  });
  await vault.write.setTier([2, parseUnits("25", 6), 300, true], {
    account: owner.account,
  });
  await vault.write.setTier([3, parseUnits("100", 6), 200, true], {
    account: owner.account,
  });

  return {
    vault,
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

/** Deploy + deposit for both players. */
export async function withDepositsFixture() {
  const base = await deployFixture();
  const amount = parseUnits("100", 6);
  await base.vault.write.deposit([amount], {
    account: base.player1.account,
  });
  await base.vault.write.deposit([amount], {
    account: base.player2.account,
  });
  return { ...base, depositAmount: amount };
}

/** Deploy + deposit + create active duel (CoinFlip, tier 1). */
export async function withActiveDuelFixture() {
  const base = await withDepositsFixture();

  const txHash = await base.vault.write.createDuel(
    [
      base.player1.account.address,
      base.player2.account.address,
      0, // CoinFlip
      1, // tier 1
    ],
    {
      account: base.operator.account,
      value: parseUnits("0.02", 18), // VRF fee in RON
    }
  );

  const receipt = await base.publicClient.waitForTransactionReceipt({
    hash: txHash,
  });

  return { ...base, duelId: 1n, txHash, receipt };
}
