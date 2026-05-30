/**
 * check-tier-parity — pre-deploy gate that asserts the on-chain CryptoDuelsVault
 * tier table matches the shared `TIERS` source of truth.
 *
 * Fulfils the "Parity test required before mainnet" note in
 * packages/shared/src/constants/tiers.ts. The frontend reads entry fees from
 * shared/tiers.ts (display + soft gate) while the contract is the escrow
 * authority (createDuel resolves the amount from tiers[tierId]); if they drift,
 * the UI misrepresents what the chain charges.
 *
 *  - mismatch (an ACTIVE on-chain tier whose amount/feeBps differs from shared)
 *    → hard fail (exit 1). Always a defect.
 *  - unseeded (a shared tier absent/inactive on-chain) → warn on testnet,
 *    hard fail with REQUIRE_ALL_SEEDED=1 or NETWORK=mainnet. The UI would offer a
 *    tier the chain reverts on.
 *
 * Run: cd contracts && npx tsx scripts/check-tier-parity.ts
 *   env: NETWORK=saigon|mainnet (default saigon), RPC_URL=..., VAULT_ADDRESS=...,
 *        REQUIRE_ALL_SEEDED=1
 */
/* biome-ignore-all lint/suspicious/noConsole: pre-deploy gate report */
import { type Address, createPublicClient, http, isAddress } from 'viem';
import { ADDRESSES } from '../../packages/shared/src/constants/addresses';
import { findTierParityIssues, type OnChainTier } from '../../packages/shared/src/constants/tier-parity';
import { TIERS } from '../../packages/shared/src/constants/tiers';

type Network = 'saigon' | 'mainnet';

function parseNetwork(raw: string | undefined): Network {
  if (raw === undefined || raw === 'saigon') return 'saigon';
  if (raw === 'mainnet') return 'mainnet';
  throw new Error(`Invalid NETWORK="${raw}" — expected 'saigon' or 'mainnet'`);
}

/**
 * Resolve the vault from the env override or the canonical table, failing loud
 * if neither is a real address. The previous `as Address` cast masked the
 * `mainnet.vault === undefined` (pre-deploy) case as a valid address — the exact
 * "TypeScript lie" addresses.ts was refactored to kill (typo mainnet/Saigon = fund loss).
 */
function resolveVault(envVault: string | undefined, fallback: Address | undefined, network: Network): Address {
  const candidate = envVault ?? fallback;
  if (candidate === undefined || !isAddress(candidate)) {
    throw new Error(`No valid vault for NETWORK=${network}: set VAULT_ADDRESS or seed ADDRESSES.${network}.vault`);
  }
  return candidate;
}

const NETWORK = parseNetwork(process.env.NETWORK);
const DEFAULT_RPC: Record<Network, string> = {
  saigon: 'https://saigon-testnet.roninchain.com/rpc',
  mainnet: 'https://api.roninchain.com/rpc',
};
const RPC_URL = process.env.RPC_URL ?? DEFAULT_RPC[NETWORK];
const VAULT = resolveVault(process.env.VAULT_ADDRESS, ADDRESSES[NETWORK].vault, NETWORK);
const REQUIRE_ALL_SEEDED = process.env.REQUIRE_ALL_SEEDED === '1' || NETWORK === 'mainnet';

const TIERS_ABI = [
  {
    inputs: [{ name: '', type: 'uint8' }],
    name: 'tiers',
    outputs: [
      { name: 'amount', type: 'uint256' },
      { name: 'feeBps', type: 'uint16' },
      { name: 'active', type: 'bool' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

async function main(): Promise<void> {
  const client = createPublicClient({ transport: http(RPC_URL) });
  console.log(`[parity] network=${NETWORK} vault=${VAULT}`);

  const onChain: OnChainTier[] = [];
  for (const tier of TIERS) {
    const [amount, feeBps, active] = await client.readContract({
      address: VAULT,
      abi: TIERS_ABI,
      functionName: 'tiers',
      args: [tier.id],
    });
    onChain.push({ id: tier.id, amount, feeBps, active });
    console.log(`[parity] tier ${tier.id} ${tier.name}: amount=${amount} feeBps=${feeBps} active=${active}`);
  }

  const { mismatches, unseeded } = findTierParityIssues(onChain, TIERS);
  let failed = false;

  for (const m of mismatches) {
    failed = true;
    console.error(`[parity] MISMATCH tier ${m.id} ${m.field}: on-chain=${m.onChain} expected=${m.expected}`);
  }

  if (unseeded.length > 0) {
    const ids = unseeded.map((u) => u.id).join(', ');
    if (REQUIRE_ALL_SEEDED) {
      failed = true;
      console.error(`[parity] UNSEEDED tiers ${ids} — must be seeded before mainnet`);
    } else {
      console.warn(`[parity] WARNING: tiers ${ids} not seeded on-chain (acceptable pre-launch)`);
    }
  }

  if (failed) {
    console.error('[parity] FAILED — on-chain tier table does not satisfy the gate');
    process.exit(1);
  }
  console.log('[parity] OK — on-chain tiers match shared/tiers.ts');
}

main().catch((err: unknown) => {
  console.error('[parity] ERROR:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
