import { network } from 'hardhat';
import { encodeFunctionData, getContract, parseUnits } from 'viem';
import { Artifact_CryptoDuelsVault } from '../../generated/artifacts/CryptoDuelsVault.js';
import { Artifact_MockERC20 } from '../../generated/artifacts/MockERC20.js';
import { Artifact_MockVRFCoordinator } from '../../generated/artifacts/MockVRFCoordinator.js';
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
];
/**
 * Shared test fixture: deploys all contracts behind ERC1967 proxy,
 * mints USDC, configures tiers.
 */
export async function deployFixture() {
    const { viem } = await network.create();
    const publicClient = await viem.getPublicClient();
    const testClient = await viem.getTestClient();
    const [owner, operator, player1, player2, feeRON, feeTreasury, feeOps, outsider] = await viem.getWalletClients();
    // Deploy mock USDC (6 decimals). Re-bind with statically-typed ABI for narrowing.
    const usdcDeployed = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);
    const usdc = getContract({
        abi: Artifact_MockERC20.abi,
        address: usdcDeployed.address,
        client: { public: publicClient, wallet: owner },
    });
    // Deploy mock VRF coordinator. Re-bind for typing.
    const vrfCoordinatorDeployed = await viem.deployContract('MockVRFCoordinator');
    const vrfCoordinator = getContract({
        abi: Artifact_MockVRFCoordinator.abi,
        address: vrfCoordinatorDeployed.address,
        client: { public: publicClient, wallet: owner },
    });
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
    const vault = getContract({
        abi: Artifact_CryptoDuelsVault.abi,
        address: proxy.address,
        client: { public: publicClient, wallet: owner },
    });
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
export async function withDepositsFixture() {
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
export async function withActiveDuelFixture() {
    const base = await withDepositsFixture();
    const txHash = await base.vault.write.createDuel([
        base.player1.account.address,
        base.player2.account.address,
        0, // CoinFlip
        1, // tier 1
    ], {
        account: base.operator.account,
        value: parseUnits('0.02', 18), // VRF fee in RON
    });
    const receipt = await base.publicClient.waitForTransactionReceipt({
        hash: txHash,
    });
    return { ...base, duelId: 1n, txHash, receipt };
}
//# sourceMappingURL=fixtures.js.map