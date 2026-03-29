/**
 * Configure vault tiers on Saigon testnet.
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/configure-tiers.ts --network saigon
 *
 * Requires .env with DEPLOYER_PRIVATE_KEY and SAIGON_RPC_URL.
 * The deployer must have DEFAULT_ADMIN_ROLE on the vault.
 */

import 'dotenv/config';
import {
  createPublicClient,
  createWalletClient,
  http,
  parseUnits,
  formatUnits,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

function isHex(value: string): value is Hex {
  return /^0x[0-9a-fA-F]{64}$/.test(value);
}

function toHex(value: string): Hex {
  if (!isHex(value)) throw new Error('Invalid hex string');
  return value;
}

// --- Saigon testnet chain definition ---
const saigon = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://saigon-testnet.roninchain.com/rpc'] },
  },
} as const;

// --- Vault ABI (only setTier + tiers needed) ---
const vaultAbi = [
  {
    inputs: [
      { internalType: 'uint8', name: 'tierId', type: 'uint8' },
      { internalType: 'uint256', name: 'amount', type: 'uint256' },
      { internalType: 'uint16', name: 'feeBps', type: 'uint16' },
      { internalType: 'bool', name: 'active', type: 'bool' },
    ],
    name: 'setTier',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint8', name: '', type: 'uint8' }],
    name: 'tiers',
    outputs: [
      { internalType: 'uint256', name: 'amount', type: 'uint256' },
      { internalType: 'uint16', name: 'feeBps', type: 'uint16' },
      { internalType: 'bool', name: 'active', type: 'bool' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

// --- Configuration ---
const VAULT_ADDRESS: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';

interface TierSetup {
  tierId: number;
  amountUsdc: string;
  feeBps: number;
}

const TIERS: TierSetup[] = [
  { tierId: 1, amountUsdc: '1', feeBps: 500 },   // 1 USDC, 5% fee
  { tierId: 2, amountUsdc: '5', feeBps: 400 },   // 5 USDC, 4% fee
  { tierId: 3, amountUsdc: '10', feeBps: 350 },  // 10 USDC, 3.5% fee
];

async function main(): Promise<void> {
  const rpcUrl = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
  const rawKey = process.env.DEPLOYER_PRIVATE_KEY;

  if (!rawKey || !/^0x[0-9a-fA-F]{64}$/.test(rawKey)) {
    console.error('DEPLOYER_PRIVATE_KEY must be a valid 0x-prefixed 32-byte hex string');
    process.exit(1);
  }

  const privateKey = toHex(rawKey);

  const account = privateKeyToAccount(privateKey);
  console.log(`\nDeployer: ${account.address}`);
  console.log(`Vault:    ${VAULT_ADDRESS}`);
  console.log(`Network:  Saigon (202601)\n`);

  const publicClient = createPublicClient({
    chain: saigon,
    transport: http(rpcUrl),
  });

  const walletClient = createWalletClient({
    account,
    chain: saigon,
    transport: http(rpcUrl),
  });

  // Verify connectivity
  const blockNumber = await publicClient.getBlockNumber();
  console.log(`Connected — block #${blockNumber}\n`);

  // Configure each tier
  for (const tier of TIERS) {
    const amount = parseUnits(tier.amountUsdc, 6);
    console.log(
      `Setting tier ${tier.tierId}: ${tier.amountUsdc} USDC, ${tier.feeBps} bps (${tier.feeBps / 100}% fee), active=true`,
    );

    const hash = await walletClient.writeContract({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      functionName: 'setTier',
      args: [tier.tierId, amount, tier.feeBps, true],
    });

    console.log(`  tx: ${hash}`);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    console.log(`  status: ${receipt.status} (block #${receipt.blockNumber})\n`);

    if (receipt.status !== 'success') {
      console.error(`  FAILED — tier ${tier.tierId} was not configured`);
      process.exit(1);
    }
  }

  // Verify all tiers were set correctly
  console.log('--- Verification ---\n');
  for (const tier of TIERS) {
    const [amount, feeBps, active] = await publicClient.readContract({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      functionName: 'tiers',
      args: [tier.tierId],
    });

    const expected = parseUnits(tier.amountUsdc, 6);
    const ok =
      amount === expected && feeBps === tier.feeBps && active === true;

    console.log(
      `Tier ${tier.tierId}: ${formatUnits(amount, 6)} USDC, ${feeBps} bps, active=${active} ${ok ? '✓' : '✗ MISMATCH'}`,
    );

    if (!ok) {
      console.error(`Expected: ${tier.amountUsdc} USDC, ${tier.feeBps} bps, active=true`);
      process.exit(1);
    }
  }

  console.log('\nAll tiers configured successfully.');
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
