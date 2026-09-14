/**
 * Deploy the local stack for F2-P0 integration tests.
 *
 * Deploys to a running hardhat node:
 *   1. MockERC20 (acting as USDC, 6 decimals)
 *   2. MockVRFCoordinator
 *   3. GameResolver
 *   4. CryptoDuelsVault implementation + TestProxy (UUPS proxy). The vault's
 *      initialize() is embedded as the proxy constructor's initData, so the
 *      proxy is live-initialized in a single deploy. Mirrors production, which
 *      also runs UUPS (via rocketh): same implementation + proxy + initialize.
 *   5. Mint 1000 USDC to player A and player B
 *
 * Returns the addresses for `.env.integration`.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

/* biome-ignore-all lint/suspicious/noConsole: deploy progress trace */
import {
  type Address,
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  type Hex,
  http,
  parseUnits,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const RPC_URL = 'http://127.0.0.1:8545';
const CHAIN_ID = 31337;

// Hardhat default deterministic accounts.
export const DEPLOYER_PK: Hex =
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
export const PLAYER_A_ADDR: Address = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
export const PLAYER_B_ADDR: Address = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
export const OPERATOR_ADDR: Address = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC'; // hardhat #2
export const FEE_RON_ADDR: Address = '0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc'; // hardhat #5
export const FEE_TREASURY_ADDR: Address = '0x976EA74026E726554dB657fA54763abd0C3a0aa9'; // hardhat #6
export const FEE_OPS_ADDR: Address = '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955'; // hardhat #7

const hardhatLocal = {
  id: CHAIN_ID,
  name: 'Hardhat Local',
  nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
} as const;

type Artifact = { abi: readonly unknown[]; bytecode: Hex };

// ESM: __dirname is not defined (root package.json has "type": "module").
// Derive the repo root from this file's location via import.meta.url.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function loadArtifact(folder: string, name: string): Artifact {
  const root = join(REPO_ROOT, 'contracts', 'artifacts', 'contracts');
  const path = join(root, folder, `${name}.json`);
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (
    typeof raw !== 'object' ||
    raw === null ||
    !Array.isArray((raw as { abi?: unknown }).abi) ||
    typeof (raw as { bytecode?: unknown }).bytecode !== 'string'
  ) {
    throw new Error(`Invalid artifact ${path}: expected { abi: [], bytecode: "0x.." }`);
  }
  // Shape validated above — safe to narrow.
  const { abi, bytecode } = raw as Artifact;
  return { abi, bytecode };
}

/** Narrow viem's `contractAddress: Address | null | undefined` — null/undefined
 *  means the deploy tx mined without creating a contract (revert/invalid).
 *  Fail loud instead of casting to Address and pointing later calls at a
 *  non-existent address. */
function requireAddress(addr: Address | null | undefined, label: string): Address {
  if (!addr) {
    throw new Error(`${label} deploy failed: receipt has no contractAddress`);
  }
  return addr;
}

export type DeployedAddresses = {
  vault: Address;
  usdc: Address;
  vrf: Address;
  resolver: Address;
  feeRon: Address;
  feeTreasury: Address;
  feeOps: Address;
  operator: Address;
  deployer: Address;
};

export async function deployStack(): Promise<DeployedAddresses> {
  const account = privateKeyToAccount(DEPLOYER_PK);
  const publicClient = createPublicClient({ chain: hardhatLocal, transport: http(RPC_URL) });
  const walletClient = createWalletClient({
    account,
    chain: hardhatLocal,
    transport: http(RPC_URL),
  });

  const mockErc20 = loadArtifact('test/MockERC20.sol', 'MockERC20');
  const mockVrf = loadArtifact('test/MockVRFCoordinator.sol', 'MockVRFCoordinator');
  const gameResolver = loadArtifact('GameResolver.sol', 'GameResolver');
  const vault = loadArtifact('CryptoDuelsVault.sol', 'CryptoDuelsVault');
  const testProxy = loadArtifact('test/TestProxy.sol', 'TestProxy');

  console.log('[deploy] MockUSDC...');
  const usdcHash = await walletClient.deployContract({
    abi: mockErc20.abi,
    bytecode: mockErc20.bytecode,
    args: ['Mock USDC', 'USDC', 6],
  });
  const usdcReceipt = await publicClient.waitForTransactionReceipt({ hash: usdcHash });
  const usdc = requireAddress(usdcReceipt.contractAddress, 'USDC');
  console.log(`[deploy] USDC = ${usdc}`);

  console.log('[deploy] MockVRFCoordinator...');
  const vrfHash = await walletClient.deployContract({
    abi: mockVrf.abi,
    bytecode: mockVrf.bytecode,
    args: [],
  });
  const vrfReceipt = await publicClient.waitForTransactionReceipt({ hash: vrfHash });
  const vrf = requireAddress(vrfReceipt.contractAddress, 'MockVRFCoordinator');
  console.log(`[deploy] VRF = ${vrf}`);

  console.log('[deploy] GameResolver...');
  const resolverHash = await walletClient.deployContract({
    abi: gameResolver.abi,
    bytecode: gameResolver.bytecode,
    args: [],
  });
  const resolverReceipt = await publicClient.waitForTransactionReceipt({ hash: resolverHash });
  const resolver = requireAddress(resolverReceipt.contractAddress, 'GameResolver');
  console.log(`[deploy] Resolver = ${resolver}`);

  console.log('[deploy] CryptoDuelsVault (implementation)...');
  const implHash = await walletClient.deployContract({
    abi: vault.abi,
    bytecode: vault.bytecode,
    args: [vrf],
  });
  const implReceipt = await publicClient.waitForTransactionReceipt({ hash: implHash });
  const implAddr = requireAddress(implReceipt.contractAddress, 'CryptoDuelsVault impl');
  console.log(`[deploy] Vault impl = ${implAddr}`);

  console.log('[deploy] TestProxy(impl, initData) — UUPS proxy with embedded init');
  const initData = encodeFunctionData({
    abi: vault.abi,
    functionName: 'initialize',
    args: [
      account.address,
      OPERATOR_ADDR,
      FEE_RON_ADDR,
      FEE_TREASURY_ADDR,
      FEE_OPS_ADDR,
      resolver,
      usdc,
    ],
  });
  const proxyHash = await walletClient.deployContract({
    abi: testProxy.abi,
    bytecode: testProxy.bytecode,
    args: [implAddr, initData],
  });
  const proxyReceipt = await publicClient.waitForTransactionReceipt({ hash: proxyHash });
  const vaultAddr = requireAddress(proxyReceipt.contractAddress, 'TestProxy');
  console.log(`[deploy] Vault proxy = ${vaultAddr}`);

  // Mint 1000 USDC to player A and player B
  for (const [label, addr] of [
    ['A', PLAYER_A_ADDR],
    ['B', PLAYER_B_ADDR],
  ] as const) {
    const mintHash = await walletClient.writeContract({
      address: usdc,
      abi: mockErc20.abi,
      functionName: 'mint',
      args: [addr, parseUnits('1000', 6)],
    });
    await publicClient.waitForTransactionReceipt({ hash: mintHash });
    console.log(`[deploy] minted 1000 USDC to player ${label} (${addr})`);
  }

  // Configure tier 1: 1 USDC entry, 500 bps (5%) fee. Used by RED-4.
  // Matches on-chain Saigon production config: tiers(1) = 1_000000, 500 bps.
  // The deployer holds DEFAULT_ADMIN_ROLE — only role authorized to set tiers.
  const setTierHash = await walletClient.writeContract({
    address: vaultAddr,
    abi: vault.abi,
    functionName: 'setTier',
    args: [1, parseUnits('1', 6), 500, true],
  });
  await publicClient.waitForTransactionReceipt({ hash: setTierHash });
  console.log('[deploy] tier 1 set: 1 USDC entry, 5% fee, active');

  // Register skill game types so createDuel(gameType=chess/pong) does not revert.
  // Without setSkillGameType(gameType, true), the vault reverts with NotSkillGame on
  // resolveSkillDuel and ALSO misroutes VRF-less duels. The deployer holds
  // DEFAULT_ADMIN_ROLE — the only role authorised to call setSkillGameType.
  // CHESS_GAME_ID=3, PONG_GAME_ID=4 — must match apps/web/src/games/registry.ts.
  for (const [label, gameType] of [
    ['chess', 3],
    ['pong', 4],
  ] as const) {
    const skillHash = await walletClient.writeContract({
      address: vaultAddr,
      abi: vault.abi,
      functionName: 'setSkillGameType',
      args: [gameType, true],
    });
    await publicClient.waitForTransactionReceipt({ hash: skillHash });
    console.log(`[deploy] setSkillGameType(${gameType}, true) — ${label} registered as skill game`);
  }

  return {
    vault: vaultAddr,
    usdc,
    vrf,
    resolver,
    feeRon: FEE_RON_ADDR,
    feeTreasury: FEE_TREASURY_ADDR,
    feeOps: FEE_OPS_ADDR,
    operator: OPERATOR_ADDR,
    deployer: account.address,
  };
}
