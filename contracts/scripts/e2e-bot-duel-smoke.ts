/**
 * E2E Bot Duel Smoke Test — match → createDuel → wait DuelResolved ≤30s → report.
 *
 * Code complete, marked NOT-RUN — requires post-upgrade execution on Saigon
 * with real operator wallet and bot wallet.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/e2e-bot-duel-smoke.ts
 *
 * Requires OPERATOR_PRIVATE_KEY and BOT_PRIVATE_KEY in .env.
 */

import 'dotenv/config';
import {
  type Address,
  type Chain,
  createPublicClient,
  createWalletClient,
  getAbiItem,
  http,
  isHex,
  parseAbi,
  parseUnits,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const saigon: Chain = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
};

const VAULT_ADDRESS: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';

const VAULT_ABI = parseAbi([
  'function createDuel(address player1, address player2, uint8 gameType, uint8 tier) payable',
  'function duels(uint256) view returns (address player1, address player2, uint256 amount, uint8 gameType, uint8 tier, uint8 status, uint256 seed, bytes32 vrfRequestHash)',
  'function deposit(uint256 amount)',
  // CryptoDuelsVault.sol L100
  'event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee)',
]);

const DUEL_RESOLVED_EVENT = getAbiItem({ abi: VAULT_ABI, name: 'DuelResolved' });

const MATCH_TIMEOUT_MS = 60_000;
const DUEL_RESOLVED_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 1_000;

// NOT-RUN: requires post-upgrade execution on Saigon
const NOT_RUN = true;

function validatePrivateKey(value: string | undefined, name: string): `0x${string}` {
  if (!value) {
    console.error(`ERROR: Missing ${name} in .env`);
    process.exit(1);
  }
  if (!isHex(value) || value.length !== 66) {
    console.error(
      `ERROR: ${name} must be a 0x-prefixed 64 hex-char string (32 bytes), got ${value.length} chars`,
    );
    process.exit(1);
  }
  return value as `0x${string}`;
}

async function main() {
  if (NOT_RUN) {
    console.log('E2E Bot Duel Smoke — NOT-RUN (requires post-upgrade execution)');
    console.log('Remove NOT_RUN flag after upgrading vault to V10 on Saigon.');
    process.exit(0);
  }

  const operatorPk = validatePrivateKey(process.env.OPERATOR_PRIVATE_KEY, 'OPERATOR_PRIVATE_KEY');
  const botPk = validatePrivateKey(process.env.BOT_PRIVATE_KEY, 'BOT_PRIVATE_KEY');

  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
  const operatorAccount = privateKeyToAccount(operatorPk);
  const botAccount = privateKeyToAccount(botPk);

  console.log('\n=== E2E Bot Duel Smoke (Saigon) ===');
  console.log(`Vault:     ${VAULT_ADDRESS}`);
  console.log(`Operator:  ${operatorAccount.address}`);
  console.log(`Bot:       ${botAccount.address}`);

  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account: operatorAccount, chain: saigon, transport: http(rpcUrl) });

  // Step 1: Match (simulated — in real flow, matchmaking engine pairs players)
  console.log('\n[1/4] Simulating match...');
  const matchStart = Date.now();
  // In production, this would be the matchmaking result
  const player1 = botAccount.address;
  const player2 = operatorAccount.address;
  console.log(`  Matched: ${player1} vs ${player2}`);

  // Step 2: Create duel (operator signs)
  console.log('\n[2/4] Creating duel (operator)...');
  const createStart = Date.now();
  const createTx = await walletClient.writeContract({
    address: VAULT_ADDRESS,
    abi: VAULT_ABI,
    functionName: 'createDuel',
    args: [player1, player2, 0, 1], // CoinFlip, tier 1
    value: parseUnits('0.05', 18), // VRF fee
  });
  console.log(`  createDuel tx: ${createTx}`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash: createTx });
  if (receipt.status !== 'success') {
    console.error('  STOP — createDuel reverted');
    process.exit(1);
  }
  console.log(`  Confirmed in block ${receipt.blockNumber} (${Date.now() - createStart}ms)`);

  // Step 3: Wait for DuelResolved event (≤30s)
  console.log('\n[3/4] Waiting for DuelResolved event...');
  const duelStart = Date.now();
  let resolved = false;

  while (Date.now() - duelStart < DUEL_RESOLVED_TIMEOUT_MS) {
    // Check for DuelResolved logs in recent blocks (typed event filter — vault emits other events too)
    const logs = await publicClient.getLogs({
      address: VAULT_ADDRESS,
      event: DUEL_RESOLVED_EVENT,
      args: {},
      fromBlock: receipt.blockNumber,
      toBlock: 'latest',
    });

    if (logs.length > 0) {
      resolved = true;
      const elapsed = Date.now() - duelStart;
      console.log(`  DuelResolved received in ${elapsed}ms`);
      break;
    }

    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }

  if (!resolved) {
    console.error(`  STOP — DuelResolved not received within ${DUEL_RESOLVED_TIMEOUT_MS / 1000}s`);
    process.exit(1);
  }

  // Step 4: Report latency
  const totalWallClock = Date.now() - matchStart;
  console.log(`\n[4/4] Results:`);
  console.log(`  Match to DuelResolved: ${totalWallClock}ms`);
  console.log(`  Target: ≤30s (30000ms)`);
  console.log(`  Status: ${totalWallClock <= 30_000 ? 'PASS' : 'FAIL'}`);

  if (totalWallClock > 30_000) {
    console.error(`\nSmoke test FAILED — wall-clock ${totalWallClock}ms exceeds 30s target`);
    process.exit(1);
  }

  console.log('\n=== E2E Bot Duel Smoke: PASS ===');
}

main().catch((err) => {
  console.error('\nSmoke test failed:', err);
  process.exit(1);
});
