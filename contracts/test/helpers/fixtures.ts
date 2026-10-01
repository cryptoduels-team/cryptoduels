import type {
  GetContractReturnType,
  HardhatViemHelpers,
  PublicClient,
  TestClient,
  WalletClient,
} from '@nomicfoundation/hardhat-viem/types';
import { network } from 'hardhat';
import { encodeFunctionData, getContract, parseUnits } from 'viem';
import { Artifact_CryptoDuelsVault } from '../../generated/artifacts/CryptoDuelsVault.js';
import { Artifact_MockERC20 } from '../../generated/artifacts/MockERC20.js';
import { Artifact_MockVRFCoordinator } from '../../generated/artifacts/MockVRFCoordinator.js';

/**
 * Explicit return-type annotation for fixture functions.
 *
 * Why this is needed (TS7056): the inferred return types of these fixtures
 * exceed TypeScript's serialization limit because `getContract({ abi: ... })`
 * with const-typed ABIs (122 entries for CryptoDuelsVault, dozens for the
 * others) produces a `GetContractReturnType` too large to materialise as a
 * `.d.ts` symbol. The fix is to make the (already-correct) type explicit so
 * the checker no longer tries to serialise it.
 *
 * Why we import composed types from `@nomicfoundation/hardhat-viem/types`
 * instead of assembling them from raw `viem` primitives: the hardhat-viem
 * helpers (`getWalletClients`, `getPublicClient`, `getTestClient`,
 * `deployContract`) already return these exact pre-composed shapes. Sourcing
 * the type from the same module that produces the value guarantees structural
 * identity — a previous attempt to define a custom `WalletClientLike` cascaded
 * into 14 errors in vrf-fulfillment.test.ts because viem's `Account` has ~24
 * required properties our relaxed shape didn't satisfy. See engram
 * tech-debt/contracts/fixtures-ts7056-cascade for the failed-attempt log.
 */
type VaultContract = GetContractReturnType<typeof Artifact_CryptoDuelsVault.abi>;
type UsdcContract = GetContractReturnType<typeof Artifact_MockERC20.abi>;
type VrfCoordinatorContract = GetContractReturnType<typeof Artifact_MockVRFCoordinator.abi>;

/**
 * `viem.deployContract` from hardhat-viem returns a `ContractReturnType` whose
 * narrowed shape depends on the artifact map. For contracts deployed without
 * a re-bind (vaultImpl, resolver) we expose just the address.
 *
 * Reduction verified, not assumed: grep across all 23 downstream test files
 * that import this helper turned up zero calls to `vaultImpl.read|write` or
 * `resolver.read|write`. The two test files that DO call `resolver.read.resolve`
 * (test/GameResolver.test.ts, test/invariants/resolver.property.test.ts) deploy
 * their own standalone resolver and never import from this fixture.
 */
type DeployedContract = { address: `0x${string}` };

/**
 * The hardhat-viem helpers surface (`deployContract`, `getPublicClient`,
 * `getWalletClients`, `getTestClient`, etc.). Downstream tests re-use this to
 * deploy additional contracts inside individual `it` blocks
 * (e.g. `await viem.deployContract('GameResolver')`).
 *
 * Re-exporting `HardhatViemHelpers` keeps the typing surface unified with the
 * hardhat plugin: any breaking change to the helpers in a future hardhat-viem
 * version surfaces here at type-check time instead of at runtime.
 */

/**
 * Structural handle for a contract bound with {@link bindContract}.
 *
 * viem 2.56 no longer exports a `Contract` type and the helper deliberately
 * erases the ABI (it accepts untyped clients), so the read/write surfaces
 * cannot be inferred. Declared once here rather than re-shimmed per test file.
 * The index signatures stay loose (`unknown[]` args would force a cast at
 * every call site); this is test scaffolding, never production code.
 */
export type BoundContract = {
  address: `0x${string}`;
  read: Record<string, (...args: any[]) => any>;
  write: Record<string, (...args: any[]) => any>;
};

/** Wrap viem's `getContract` — the only place `as any` is needed because
 * hardhat-viem's client types don't satisfy viem's internal `KeyedClient`
 * generic constraint (excess L2 action properties). Callers cast the result to
 * `BoundContract` to get the loose `.read`/`.write` surfaces.
 */
export function bindContract<const Abi extends readonly unknown[]>({
  abi,
  address,
  client,
}: {
  abi: Abi;
  address: `0x${string}`;
  client: { public?: unknown; wallet?: unknown } | { public: unknown; wallet?: unknown };
}): unknown {
  return getContract({ abi, address, client } as any);
}
type ViemHelpers = HardhatViemHelpers;

export interface DeployFixture {
  vault: VaultContract;
  vaultImpl: DeployedContract;
  usdc: UsdcContract;
  resolver: DeployedContract;
  vrfCoordinator: VrfCoordinatorContract;
  publicClient: PublicClient;
  testClient: TestClient;
  viem: ViemHelpers;
  owner: WalletClient;
  operator: WalletClient;
  player1: WalletClient;
  player2: WalletClient;
  feeRON: WalletClient;
  feeTreasury: WalletClient;
  feeOps: WalletClient;
  outsider: WalletClient;
}

export interface WithDepositsFixture extends DeployFixture {
  depositAmount: bigint;
}

export interface WithActiveDuelFixture extends WithDepositsFixture {
  duelId: bigint;
  txHash: `0x${string}`;
  receipt: Awaited<ReturnType<PublicClient['waitForTransactionReceipt']>>;
}

// ABI fragment for initialize
export const INITIALIZE_ABI = [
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
 * Shared test fixture: deploys all contracts behind ERC1967 proxy,
 * mints USDC, configures tiers.
 */
export async function deployFixture(): Promise<DeployFixture> {
  const { viem } = await network.create();
  const publicClient: PublicClient = await viem.getPublicClient();
  const testClient = await viem.getTestClient();

  const [owner, operator, player1, player2, feeRON, feeTreasury, feeOps, outsider] =
    await viem.getWalletClients();

  // Deploy mock USDC (6 decimals). Re-bind with statically-typed ABI for narrowing.
  const usdcDeployed = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);
  const usdc = bindContract({
    abi: Artifact_MockERC20.abi,
    address: usdcDeployed.address,
    client: { public: publicClient, wallet: owner },
  }) as any;

  // Deploy mock VRF coordinator. Re-bind for typing.
  const vrfCoordinatorDeployed = await viem.deployContract('MockVRFCoordinator');
  const vrfCoordinator = bindContract({
    abi: Artifact_MockVRFCoordinator.abi,
    address: vrfCoordinatorDeployed.address,
    client: { public: publicClient, wallet: owner },
  }) as any;

  // Deploy GameResolver
  const resolver = await viem.deployContract('GameResolver');

  // Deploy CryptoDuelsVault implementation
  const vaultImpl = await viem.deployContract('CryptoDuelsVault', [vrfCoordinatorDeployed.address]);

  // Encode initialize call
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

  // Deploy TestProxy pointing to vault implementation
  const proxy = await viem.deployContract('TestProxy', [vaultImpl.address, initData]);

  // Build vault with statically-typed ABI so reads narrow correctly (viem getContractAt
  // from hardhat-viem returns `unknown` because the ABI flows at runtime, not at type level).
  // Importing the const-typed ABI from generated artifacts gives full type narrowing.
  const vault = bindContract({
    abi: Artifact_CryptoDuelsVault.abi,
    address: proxy.address,
    client: { public: publicClient, wallet: owner },
  }) as any;

  // Mint USDC to players
  const MINT_AMOUNT = parseUnits('1000', 6);
  await usdc.write.mint([player1.account.address, MINT_AMOUNT]);
  await usdc.write.mint([player2.account.address, MINT_AMOUNT]);

  // Approve vault for both players
  const MAX_APPROVE = parseUnits('1000000', 6);
  await usdc.write.approve([vault.address, MAX_APPROVE], {
    account: player1.account,
  });
  await usdc.write.approve([vault.address, MAX_APPROVE], {
    account: player2.account,
  });

  // Configure tiers
  await vault.write.setTier([1, parseUnits('5', 6), 400, true], {
    account: owner.account,
  });
  await vault.write.setTier([2, parseUnits('25', 6), 300, true], {
    account: owner.account,
  });
  await vault.write.setTier([3, parseUnits('100', 6), 200, true], {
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
export async function withDepositsFixture(): Promise<WithDepositsFixture> {
  const base = await deployFixture();
  const amount = parseUnits('100', 6);
  await base.vault.write.deposit([amount], {
    account: base.player1.account,
  });
  await base.vault.write.deposit([amount], {
    account: base.player2.account,
  });
  return { ...base, depositAmount: amount };
}

/** Deploy + deposit + create active duel (CoinFlip, tier 1). */
export async function withActiveDuelFixture(): Promise<WithActiveDuelFixture> {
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
      value: parseUnits('0.02', 18), // VRF fee in RON
    },
  );

  const receipt = await base.publicClient.waitForTransactionReceipt({
    hash: txHash,
  });

  return { ...base, duelId: 1n, txHash, receipt };
}
