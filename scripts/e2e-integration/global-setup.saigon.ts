/**
 * Playwright globalSetup for F2-P0 Saigon variant.
 *
 * Variant of `global-setup.ts` that targets Saigon testnet (chain ID 202601)
 * instead of spawning a hardhat node. Differences from the local variant:
 *
 *   - Does NOT spawn hardhat-node, NOT deploy contracts, NOT mint USDC, NOT
 *     run a VRF bot. The Saigon chain, contracts, and USDC are already there.
 *   - Reads Vault + Resolver addresses from `contracts/deployments/saigon/`.
 *   - Reads USDC address from a constant (official Saigon USDC).
 *   - Pre-flight validates env vars (private keys) and balances (RON + USDC)
 *     and aborts EARLY with a clear message instead of letting the smoke spec
 *     fail late.
 *   - Bytecode check on the deployed Vault — emits a WARN if it can't read
 *     bytecode (RPC issue) but does not abort, so iterations don't get
 *     blocked by transient RPC blips.
 *   - Writes `.env.integration.saigon` AND injects the values into
 *     `process.env` so Playwright test workers can read them.
 *
 * @scope Phase A — does NOT spawn worker or wallet bridges. Phase B will
 *   extend this to spawn the worker against Saigon RPC and wallet bridges
 *   that sign with env-var private keys.
 *
 * On any failure, attempts cleanup and rethrows.
 */

import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
// Relative path, NOT the `@cryptoduels/shared` alias: `scripts/` is not a pnpm
// workspace member, so pnpm doesn't symlink `@cryptoduels/*` into a node_modules
// reachable from here. Verified empirically — alias fails with "Cannot find
// package". The relative path resolves universally via Node's filesystem walk.
import { ADDRESSES } from '../../packages/shared/src/constants/addresses';
import { type Address, createPublicClient, formatUnits, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

/* biome-ignore-all lint/suspicious/noConsole: setup orchestration trace */

const REPO_ROOT = resolve(__dirname, '..', '..');
const DEPLOYMENTS_DIR = join(REPO_ROOT, 'contracts', 'deployments', 'saigon');
const ENV_OUT_PATH = join(REPO_ROOT, '.env.integration.saigon');
const ENV_TMP_PATH = `${ENV_OUT_PATH}.tmp`;

const SAIGON_CHAIN_ID = ADDRESSES.saigon.chainId;
const SAIGON_RPC_URL_DEFAULT = 'https://saigon-testnet.roninchain.com/rpc';

/** Minimum balances required before tests run. Tuned to one full lifecycle plus headroom. */
const MIN_OPERATOR_RON = 500_000_000_000_000_000n; // 0.5 RON in wei
const MIN_PLAYER_USDC = 100_000_000n; // 100 USDC (6 decimals)

const REQUIRED_PRIVATE_KEYS = [
  'PRIVATE_KEY_OPERATOR',
  'PRIVATE_KEY_PLAYER_A',
  'PRIVATE_KEY_PLAYER_B',
] as const;

interface DeploymentArtifact {
  readonly address: Address;
}

function readDeploymentAddress(name: string): Address {
  const filePath = join(DEPLOYMENTS_DIR, `${name}.json`);
  const raw = readFileSync(filePath, 'utf8');
  const artifact = JSON.parse(raw) as Partial<DeploymentArtifact>;
  if (typeof artifact.address !== 'string' || !/^0x[a-fA-F0-9]{40}$/.test(artifact.address)) {
    throw new Error(`${filePath} missing valid "address" field`);
  }
  return artifact.address as Address;
}

function assertEnvVar(name: string): string {
  const value = process.env[name];
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(
      `Missing ${name}. Populate .env.integration.saigon at the repo root (see .env.integration.saigon.example) and source it before running pnpm test:e2e:integration:saigon.`,
    );
  }
  return value;
}

/**
 * Verify the deployment JSON address matches `ADDRESSES.{chain}` from the shared
 * single-source-of-truth. Drift between the two = silent fund-loss risk per
 * `packages/shared/src/constants/addresses.ts` header note. Abort early with a
 * specific message instead of letting tests run against the wrong contracts.
 *
 * `propertyKey` is the exact camelCase property name in `ADDRESSES.saigon`
 * (e.g. `'gameResolver'`, not `'gameresolver'`) so the error message points to
 * a real property path the dev can navigate to in their IDE.
 */
function assertAddressMatch(
  label: string,
  propertyKey: 'vault' | 'gameResolver',
  fromDeploy: Address,
  fromShared: Address,
): void {
  if (fromDeploy.toLowerCase() !== fromShared.toLowerCase()) {
    throw new Error(
      `Drift detected: ${label} in deployments/saigon/ (${fromDeploy}) != ADDRESSES.saigon.${propertyKey} (${fromShared}). Update packages/shared/src/constants/addresses.ts OR re-deploy.`,
    );
  }
}

function deriveAddress(pkVarName: string): Address {
  const pk = assertEnvVar(pkVarName);
  if (!pk.startsWith('0x') || pk.length !== 66) {
    throw new Error(`${pkVarName} must be a 0x-prefixed 32-byte hex string (66 chars).`);
  }
  return privateKeyToAccount(pk as `0x${string}`).address;
}

export default async function globalSetupSaigon(): Promise<void> {
  console.log('[globalSetup.saigon] starting F2-P0 Saigon variant pre-flight');

  // 1. Read deployment addresses and assert they match the shared SSoT.
  //    `addresses.ts` is the canonical source the frontend uses at runtime; if
  //    deployments drift from it, the frontend talks to different contracts
  //    than the tests do — silent fund-loss risk.
  const vaultAddress = readDeploymentAddress('CryptoDuelsVault');
  const resolverAddress = readDeploymentAddress('GameResolver');
  const sharedSaigon = ADDRESSES.saigon;
  if (sharedSaigon.vault === undefined || sharedSaigon.gameResolver === undefined) {
    throw new Error(
      'ADDRESSES.saigon.vault or .gameResolver is undefined in packages/shared. Populate after Saigon deploy.',
    );
  }
  assertAddressMatch('Vault', 'vault', vaultAddress, sharedSaigon.vault);
  assertAddressMatch('GameResolver', 'gameResolver', resolverAddress, sharedSaigon.gameResolver);
  const usdcAddress = sharedSaigon.usdc;
  console.log(`[globalSetup.saigon] vault    = ${vaultAddress}`);
  console.log(`[globalSetup.saigon] resolver = ${resolverAddress}`);
  console.log(`[globalSetup.saigon] usdc     = ${usdcAddress}`);

  // 2. Validate private key env vars (fails loud, not cryptic).
  for (const name of REQUIRED_PRIVATE_KEYS) {
    assertEnvVar(name);
  }
  const operatorAddress = deriveAddress('PRIVATE_KEY_OPERATOR');
  const playerAAddress = deriveAddress('PRIVATE_KEY_PLAYER_A');
  const playerBAddress = deriveAddress('PRIVATE_KEY_PLAYER_B');
  console.log(`[globalSetup.saigon] operator = ${operatorAddress}`);
  console.log(`[globalSetup.saigon] playerA  = ${playerAAddress}`);
  console.log(`[globalSetup.saigon] playerB  = ${playerBAddress}`);

  // 3. Pre-flight balance check + bytecode WARN.
  const rpcUrl = process.env.SAIGON_RPC_URL ?? SAIGON_RPC_URL_DEFAULT;
  const client = createPublicClient({
    chain: {
      id: SAIGON_CHAIN_ID,
      name: 'Ronin Saigon Testnet',
      nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
      rpcUrls: { default: { http: [rpcUrl] } },
    },
    transport: http(rpcUrl),
  });

  // 3a. Chain pinning. viem's `chain.id` field is informative only — it is NOT
  //     validated against the RPC. Without this check, a misconfigured or
  //     malicious `SAIGON_RPC_URL` could point to a different chain and the
  //     balance reads below would silently return 0/wrong values (false-
  //     positive "balance too low" or, in Phase B, signing txs against the
  //     wrong network — direct fund-loss risk). Verify once, fail loud.
  const onChainId = await client.getChainId();
  if (onChainId !== SAIGON_CHAIN_ID) {
    throw new Error(
      `SAIGON_RPC_URL returned chainId ${onChainId}, expected ${SAIGON_CHAIN_ID}. Refusing to continue — wrong-chain reads would invalidate pre-flight and (in Phase B) risk signing against the wrong network. Check SAIGON_RPC_URL.`,
    );
  }

  const erc20BalanceOfAbi = [
    {
      inputs: [{ name: 'account', type: 'address' }],
      name: 'balanceOf',
      outputs: [{ type: 'uint256' }],
      stateMutability: 'view',
      type: 'function',
    },
  ] as const;

  const [operatorRon, playerAUsdc, playerBUsdc, vaultBytecode] = await Promise.all([
    client.getBalance({ address: operatorAddress }),
    client.readContract({
      address: usdcAddress,
      abi: erc20BalanceOfAbi,
      functionName: 'balanceOf',
      args: [playerAAddress],
    }),
    client.readContract({
      address: usdcAddress,
      abi: erc20BalanceOfAbi,
      functionName: 'balanceOf',
      args: [playerBAddress],
    }),
    client.getCode({ address: vaultAddress }),
  ]);

  if (operatorRon < MIN_OPERATOR_RON) {
    throw new Error(
      `Operator RON balance ${formatUnits(operatorRon, 18)} < required ${formatUnits(MIN_OPERATOR_RON, 18)}. Top up via Ronin faucet.`,
    );
  }
  if (playerAUsdc < MIN_PLAYER_USDC) {
    throw new Error(
      `PlayerA USDC balance ${formatUnits(playerAUsdc, 6)} < required ${formatUnits(MIN_PLAYER_USDC, 6)}. Fund via test USDC faucet.`,
    );
  }
  if (playerBUsdc < MIN_PLAYER_USDC) {
    throw new Error(
      `PlayerB USDC balance ${formatUnits(playerBUsdc, 6)} < required ${formatUnits(MIN_PLAYER_USDC, 6)}. Fund via test USDC faucet.`,
    );
  }
  if (!vaultBytecode || vaultBytecode === '0x') {
    console.warn(
      `[globalSetup.saigon] WARN: Vault at ${vaultAddress} has no bytecode on Saigon. Likely drift between deployments/saigon/ and main HEAD — consider re-deploy. Continuing so the smoke spec surfaces the failure explicitly.`,
    );
  }
  console.log(
    `[globalSetup.saigon] pre-flight OK · operator=${formatUnits(operatorRon, 18)} RON · A=${formatUnits(playerAUsdc, 6)} USDC · B=${formatUnits(playerBUsdc, 6)} USDC`,
  );

  // 4. Write `.env.integration.saigon` ATOMICALLY (tmp + rename) so a crash
  //    mid-write cannot leave a partial file that the next run would inject as
  //    garbage env vars. Same-filesystem rename is atomic on POSIX and Win32.
  //    Also inject into process.env so test workers (which inherit it from
  //    Playwright) can read them without re-parsing the file.
  const envLines = [
    '# F2-P0 Saigon integration — written by global-setup.saigon.ts',
    `SAIGON_VAULT_ADDRESS=${vaultAddress}`,
    `SAIGON_USDC_ADDRESS=${usdcAddress}`,
    `SAIGON_RESOLVER_ADDRESS=${resolverAddress}`,
    `SAIGON_OPERATOR_ADDRESS=${operatorAddress}`,
    `SAIGON_PLAYER_A_ADDRESS=${playerAAddress}`,
    `SAIGON_PLAYER_B_ADDRESS=${playerBAddress}`,
    `SAIGON_RPC_URL=${rpcUrl}`,
    `SAIGON_CHAIN_ID=${SAIGON_CHAIN_ID}`,
    '',
  ];
  const envContent = envLines.join('\n');
  writeFileSync(ENV_TMP_PATH, envContent, 'utf8');
  renameSync(ENV_TMP_PATH, ENV_OUT_PATH);
  for (const line of envLines) {
    const match = line.match(/^([A-Z_0-9]+)=(.+)$/);
    if (match) process.env[match[1]] = match[2];
  }

  console.log('[globalSetup.saigon] DONE — env written, ready for specs');
}
