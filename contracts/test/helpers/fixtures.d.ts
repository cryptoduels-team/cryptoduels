import type { GetContractReturnType, HardhatViemHelpers, PublicClient, TestClient, WalletClient } from '@nomicfoundation/hardhat-viem/types';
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
type DeployedContract = {
    address: `0x${string}`;
};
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
export declare const INITIALIZE_ABI: readonly [{
    readonly type: "function";
    readonly name: "initialize";
    readonly inputs: readonly [{
        readonly name: "_owner";
        readonly type: "address";
    }, {
        readonly name: "_operator";
        readonly type: "address";
    }, {
        readonly name: "_feeRON";
        readonly type: "address";
    }, {
        readonly name: "_feeTreasury";
        readonly type: "address";
    }, {
        readonly name: "_feeOps";
        readonly type: "address";
    }, {
        readonly name: "_gameResolver";
        readonly type: "address";
    }, {
        readonly name: "_usdc";
        readonly type: "address";
    }];
    readonly outputs: readonly [];
    readonly stateMutability: "nonpayable";
}];
/**
 * Shared test fixture: deploys all contracts behind ERC1967 proxy,
 * mints USDC, configures tiers.
 */
export declare function deployFixture(): Promise<DeployFixture>;
/** Deploy + deposit for both players. */
export declare function withDepositsFixture(): Promise<WithDepositsFixture>;
/** Deploy + deposit + create active duel (CoinFlip, tier 1). */
export declare function withActiveDuelFixture(): Promise<WithActiveDuelFixture>;
export {};
//# sourceMappingURL=fixtures.d.ts.map