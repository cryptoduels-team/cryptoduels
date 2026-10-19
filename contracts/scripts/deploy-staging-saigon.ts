/**
 * Canonical Saigon staging deployment.
 *
 * WHY THIS EXISTS
 * ---------------
 * `deploy:saigon` (rocketh) currently cannot produce a deployable artifact: the
 * deploy-time compile ignores `viaIR` and yields 25,870 bytes for the vault, so
 * `assertDeployableBytecode` refuses it — correctly. Until that pipeline is
 * fixed, this script is the reproducible way to stand up the staging stack, and
 * it verifies every step against the chain instead of trusting a receipt.
 *
 * It deploys GameResolver + CryptoDuelsVault (implementation + ERC1967 proxy),
 * initializes it, configures every tier from the shared TIERS table, and prints
 * a summary block to paste into the staging environment.
 *
 * RUN
 * ---
 *   cd contracts
 *   set -a && . ./.env && set +a
 *   node --import tsx scripts/deploy-staging-saigon.ts
 *
 * Keys are read from the environment and never printed.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  type Hex,
  http,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { TIERS } from '../../packages/shared/src/constants/tiers.js';
import { assertDeployableBytecode, assertDeployableEnvironment } from '../rocketh/deploy-guard.js';

const ROOT = join(import.meta.dirname, '..');
const readArtifact = (path: string) =>
  JSON.parse(readFileSync(join(ROOT, 'artifacts', path), 'utf8'));
const VAULT_ART = readArtifact('contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json');
const RESOLVER_ART = readArtifact('contracts/GameResolver.sol/GameResolver.json');
const PROXY_ART = JSON.parse(
  readFileSync(join(ROOT, '..', 'node_modules/@rocketh/proxy/artifacts/ERC1967Proxy.json'), 'utf8'),
);

const FEES = { maxFeePerGas: 150_000_000_000n, maxPriorityFeePerGas: 40_000_000_000n };
const RPC = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`missing env var ${name}`);
  return value;
}

const pub = createPublicClient({ transport: http(RPC) });
const wallet = createWalletClient({
  account: privateKeyToAccount(requireEnv('DEPLOYER_PRIVATE_KEY') as Hex),
  transport: http(RPC),
});

async function deploy(label: string, data: Hex, gas: bigint): Promise<Address> {
  const tx = { data, gas, ...FEES } as Parameters<typeof wallet.sendTransaction>[0];
  const hash = await wallet.sendTransaction(tx);
  const receipt = await pub.waitForTransactionReceipt({ hash });
  const address = receipt.contractAddress;
  if (!address) throw new Error(`${label}: no address in ${hash}`);
  const code = (await pub.getCode({ address })) ?? '0x';
  const size = (code.length - 2) / 2;
  console.log(
    `${label}\n  tx     ${hash}\n  address ${address}\n  status ${receipt.status} | code ${size} B`,
  );
  if (receipt.status !== 'success' || size === 0) throw new Error(`${label}: no code deployed`);
  return address;
}

async function main(): Promise<void> {
  assertDeployableEnvironment({ network: { chain: { id: await pub.getChainId() } } });
  assertDeployableBytecode(VAULT_ART.deployedBytecode, 'CryptoDuelsVault');

  const usdc = requireEnv('USDC_ADDRESS') as Address;
  const vrf = requireEnv('VRF_ADDRESS') as Address;
  const owner = wallet.account.address;

  const resolver = await deploy('GameResolver', RESOLVER_ART.bytecode as Hex, 1_000_000n);
  const implementation = await deploy(
    'CryptoDuelsVault implementation',
    `${VAULT_ART.bytecode}${encodeAbiParameters([{ type: 'address' }], [vrf]).slice(2)}` as Hex,
    9_000_000n,
  );

  const initData = encodeFunctionData({
    abi: VAULT_ART.abi,
    functionName: 'initialize',
    args: [
      owner,
      requireEnv('OPERATOR_ADDRESS') as Address,
      requireEnv('FEE_RON_ADDRESS') as Address,
      requireEnv('FEE_TREASURY_ADDRESS') as Address,
      requireEnv('FEE_OPS_ADDRESS') as Address,
      resolver,
      usdc,
    ],
  });
  const proxy = await deploy(
    'CryptoDuelsVault proxy (initialized)',
    `${PROXY_ART.bytecode}${encodeAbiParameters(
      [{ type: 'address' }, { type: 'bytes' }],
      [implementation, initData],
    ).slice(2)}` as Hex,
    3_000_000n,
  );

  for (const tier of TIERS) {
    const call = {
      address: proxy,
      abi: VAULT_ART.abi,
      functionName: 'setTier',
      args: [BigInt(tier.id), tier.entryAmount, tier.feeBps, true],
      ...FEES,
    } as unknown as Parameters<typeof wallet.writeContract>[0];
    const hash = await wallet.writeContract(call);
    const receipt = await pub.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error(`setTier ${tier.id} reverted (${hash})`);
  }

  // Read back: a config that is not on chain did not happen.
  const window = await pub.readContract({
    address: proxy,
    abi: VAULT_ART.abi,
    functionName: 'duelExpirationBlocks',
  });
  const bounty = await pub.readContract({
    address: proxy,
    abi: VAULT_ART.abi,
    functionName: 'expirationBounty',
  });
  const rows: string[] = [];
  for (const tier of TIERS) {
    const onChain = (await pub.readContract({
      address: proxy,
      abi: VAULT_ART.abi,
      functionName: 'tiers',
      args: [BigInt(tier.id)],
    })) as readonly [bigint, number, boolean];
    const ok = onChain[0] === tier.entryAmount && Number(onChain[1]) === tier.feeBps && onChain[2];
    if (!ok) throw new Error(`tier ${tier.id} mismatch on chain: ${JSON.stringify(onChain)}`);
    rows.push(`  ${tier.name.padEnd(9)} ${onChain[0]} @ ${onChain[1]} bps`);
  }

  console.log(`\nexpiration window: ${window} blocks | bounty: ${bounty} (USDC 6dp)`);
  console.log(`tiers on chain (verified):\n${rows.join('\n')}`);
  console.log(`\n--- staging environment ---
VAULT_ADDRESS=${proxy}
GAME_RESOLVER_ADDRESS=${resolver}
VAULT_IMPLEMENTATION=${implementation}`);
}

void main().catch((error: unknown) => {
  console.error(`\nFAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
