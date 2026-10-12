/**
 * Operational CLI for ADR-0021 — duel expiration (permissionless refund).
 *
 * Modes (exact):
 *   --scan       Default. Scan 1..duelCounter(), print compact lines,
 *                report eligible-but-unexpired count.
 *   --duel <id>  Detailed verification of one duel.
 *   --execute    Send expireDuel(id) (needs --duel <id> + operator key).
 *   --help       This text.
 *
 * Guards — the tool refuses to send a transaction unless:
 *   1. The expiration window is > 0 on-chain.
 *   2. The duel status is ACTIVE.
 *   3. The current block >= createdBlock + window (verified before send).
 *   4. The duel ID is within 1..duelCounter (exists).
 *
 * Usage:
 *   # Read-only scan (no key needed):
 *   npx tsx scripts/expire-duel.ts --scan
 *
 *   # Detailed view of one duel:
 *   npx tsx scripts/expire-duel.ts --duel 42
 *
 *   # Execute expiration (requires DEPLOYER_PRIVATE_KEY + rpcUrl):
 *   npx tsx scripts/expire-duel.ts --execute --duel 42
 */

import 'dotenv/config';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  formatUnits,
  type Hex,
  http,
  parseEventLogs,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { Abi_CryptoDuelsVault } from '../generated/abis/CryptoDuelsVault.js';
import {
  DUEL_STATUS,
  duelStatusName,
  expirationDeadline,
  formatDuelReportLine,
  isExpirationEligible,
  truncAddr,
} from './lib/duel-expiration.js';
import { saigon } from './lib/saigon.js';

/* ------------------------------------------------------------------ */
/*  Constants                                                         */
/* ------------------------------------------------------------------ */

const VAULT: Address = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';

// The vault ABI comes from the generated, versioned surface
// (contracts/generated/abis/ — tracked on purpose by .gitignore so it never
// drifts from the compiled contract). An inline copy here is how the operator
// tooling ends up calling a stale interface after an upgrade.
const DUEL_ABI = Abi_CryptoDuelsVault;

/** Event signature for DuelExpired(uint256 indexed duelId). */
const DUEL_EXPIRED_EVENT_NAME = 'DuelExpired';

/* ------------------------------------------------------------------ */
/*  CLI helpers                                                       */
/* ------------------------------------------------------------------ */

function printHelp(): never {
  console.log(`
expire-duel — ADR-0021 duel expiration (permissionless refund)

USAGE:
  npx tsx scripts/expire-duel.ts --scan               # Scan all duels (default)
  npx tsx scripts/expire-duel.ts --duel <id>            # Detailed view of one duel
  npx tsx scripts/expire-duel.ts --execute --duel <id>  # Send expireDuel(tx)

OPTIONS:
  --scan       Iterate 1..duelCounter, print a compact line per duel, end with
               a summary count of eligible-but-unexpired duels. No key needed.
  --duel <id>  Detailed verification of duel <id>: status, players, amount,
               created block, deadline, blocks remaining, eligibility.
  --execute    Send expireDuel(<id>) with the operator key, wait for the
               receipt, verify the DuelExpired event, and re-read the duel
               status to confirm EXPIRED. REQUIRES DEPLOYER_PRIVATE_KEY.
  --help       Show this help text.

GUARDS:
  The --execute mode refuses to send if:
    • Expiration window is 0 (disabled on-chain)
    • Duel is not ACTIVE
    • Duel ID does not exist (id > duelCounter)
    • Current block has not reached deadline
    • --duel <id> is missing

  The tool must never send a transaction it has not first proven eligible.
`);
  process.exit(0);
}

function args(): { mode: string; duelId?: bigint } {
  const raw = process.argv.slice(2);
  let mode = 'scan';
  let duelId: bigint | undefined;

  for (let i = 0; i < raw.length; i++) {
    const arg = raw[i];
    if (arg === '--help' || arg === '-h') printHelp();
    if (arg === '--scan') mode = 'scan';
    if (arg === '--duel' && raw[i + 1]) {
      mode = 'duel';
      duelId = BigInt(raw[++i]);
    }
    if (arg === '--execute' && raw[i + 1] === '--duel' && raw[i + 2]) {
      mode = 'execute';
      duelId = BigInt(raw[i + 2]);
    }
  }

  return { mode, duelId };
}

/* ------------------------------------------------------------------ */
/*  Core read helpers                                                 */
/* ------------------------------------------------------------------ */

/** Read a single duel via a multicall batch or sequential. */
async function readDuel(
  client: ReturnType<typeof createPublicClient>,
  id: bigint,
): Promise<{
  player1: Address;
  player2: Address;
  amount: bigint;
  gameType: number;
  tier: number;
  status: number;
  createdBlock: bigint;
  vrfRequestHash: Hex;
} | null> {
  try {
    const result = await client.readContract({
      address: VAULT,
      abi: DUEL_ABI,
      functionName: 'duels',
      args: [id],
    });

    return {
      player1: result[0],
      player2: result[1],
      amount: result[2],
      gameType: result[3],
      tier: result[4],
      status: result[5],
      createdBlock: result[6],
      vrfRequestHash: result[7],
    };
  } catch {
    // Non-existent duel — all fields zero out or revert.
    return null;
  }
}

/**
 * Read every duel referenced by `duelCounter`, batched through Multicall3.
 *
 * viem's `readContract` is one `eth_call` per invocation — it does NOT aggregate
 * by itself, so a per-duel loop costs one RPC round-trip per duel. `multicall`
 * packs many reads into a single call, which is what keeps this scan practical
 * as the counter grows into the thousands.
 *
 * Falls back to sequential reads when the chain has no Multicall3 registered or
 * a batch reverts (e.g. a malformed entry), so the tool never depends on it.
 */
async function readAllDuels(
  client: ReturnType<typeof createPublicClient>,
  counter: bigint,
  batchSize = 200n,
): Promise<Awaited<ReturnType<typeof readDuel>>[]> {
  const results: Awaited<ReturnType<typeof readDuel>>[] = [];

  for (let start = 1n; start <= counter; start += batchSize) {
    const end = start + batchSize - 1n > counter ? counter : start + batchSize - 1n;
    const contracts = [];
    for (let id = start; id <= end; id++) {
      contracts.push({ address: VAULT, abi: DUEL_ABI, functionName: 'duels', args: [id] } as const);
    }

    try {
      const batch = await client.multicall({ contracts, allowFailure: true });
      for (let i = 0; i < batch.length; i++) {
        const entry = batch[i];
        if (entry.status !== 'success') {
          results.push(null);
          continue;
        }
        // The on-chain Duel struct carries more fields than this tool needs
        // (drawSeed / drawSeedStored). The first eight are the stable prefix
        // and the only ones the expiration decision reads.
        const r = entry.result;
        results.push({
          player1: r[0],
          player2: r[1],
          amount: r[2],
          gameType: r[3],
          tier: r[4],
          status: r[5],
          createdBlock: r[6],
          vrfRequestHash: r[7],
        });
      }
    } catch {
      console.warn('  (multicall unavailable — falling back to one read per duel)');
      for (let id = start; id <= end; id++) {
        results.push(await readDuel(client, id));
      }
    }
  }

  return results;
}

/* ------------------------------------------------------------------ */
/*  Mode: scan                                                        */
/* ------------------------------------------------------------------ */

async function modeScan(client: ReturnType<typeof createPublicClient>): Promise<void> {
  const counter: bigint = await client.readContract({
    address: VAULT,
    abi: DUEL_ABI,
    functionName: 'duelCounter',
  });

  const windowBlocks: bigint = await client.readContract({
    address: VAULT,
    abi: DUEL_ABI,
    functionName: 'duelExpirationBlocks',
  });

  const head = await client.getBlockNumber();

  console.log(`\n=== Duel Expiration Scan ===`);
  console.log(`Vault:          ${VAULT}`);
  console.log(`Head block:     ${head}`);
  console.log(`duelCounter:    ${counter}`);
  console.log(`Window blocks:  ${windowBlocks} ${windowBlocks === 0n ? '(DISABLED)' : ''}`);
  console.log(``);

  if (windowBlocks === 0n) {
    console.log(`WARNING: Expiration window is DISABLED (0). No duels can be expired.`);
    console.log(`expireDuel() would revert with DuelExpirationNotSeeded.\n`);
  }

  if (counter === 0n) {
    console.log('No duels exist yet (counter=0).\n');
    console.log('Summary: 0 eligible, 0 total');
    return;
  }

  const windowBlocksBn = windowBlocks;
  const eligibleButNotExpired: number[] = [];

  // One batched read for the whole range (fallback: per-duel reads).
  const allDuels = await readAllDuels(client, counter);

  for (let i = 1n; i <= counter; i++) {
    const duel = allDuels[Number(i) - 1];

    if (duel === null || duel.status === DUEL_STATUS.NONE) {
      // Non-existent or empty slot — print placeholder but don't count.
      console.log(`  ${String(Number(i)).padStart(5)}  NONE (empty)`);
      continue;
    }

    const eligible = isExpirationEligible({
      status: duel.status,
      createdBlock: duel.createdBlock,
      windowBlocks: windowBlocksBn,
      currentBlock: head,
    });

    // Count eligible ACTIVE duels that haven't been expired yet.
    if (duel.status === DUEL_STATUS.ACTIVE && eligible.eligible) {
      eligibleButNotExpired.push(Number(i));
    }

    console.log(
      formatDuelReportLine({
        id: Number(i),
        status: duel.status,
        player1: duel.player1,
        player2: duel.player2,
        amount: duel.amount,
        createdBlock: duel.createdBlock,
        windowBlocks: windowBlocksBn,
        currentBlock: head,
      }),
    );
  }

  console.log(
    `\nSummary: ${eligibleButNotExpired.length} eligible ACTIVE duel(s) found (${eligibleButNotExpired.length > 0 ? `IDs: [${eligibleButNotExpired.join(', ')}]` : 'none'})`,
  );
  console.log('');
}

/* ------------------------------------------------------------------ */
/*  Mode: duel                                                        */
/* ------------------------------------------------------------------ */

async function modeDuel(
  client: ReturnType<typeof createPublicClient>,
  duelId: bigint,
): Promise<void> {
  const counter: bigint = await client.readContract({
    address: VAULT,
    abi: DUEL_ABI,
    functionName: 'duelCounter',
  });

  const windowBlocks: bigint = await client.readContract({
    address: VAULT,
    abi: DUEL_ABI,
    functionName: 'duelExpirationBlocks',
  });

  const head = await client.getBlockNumber();

  if (duelId > counter) {
    console.error(
      `\nERROR: Duel #${duelId} does not exist (duelCounter=${counter}). Nothing to verify.\n`,
    );
    process.exit(1);
  }

  const duel = await readDuel(client, duelId);

  if (duel === null) {
    console.error(`\nERROR: Cannot read duel #${duelId}. May have been wiped or corrupted.\n`);
    process.exit(1);
  }

  const statusStr = duelStatusName(duel.status);
  const deadline = expirationDeadline(duel.createdBlock, windowBlocks);
  const eligible = isExpirationEligible({
    status: duel.status,
    createdBlock: duel.createdBlock,
    windowBlocks,
    currentBlock: head,
  });
  const blocksRemaining =
    windowBlocks > 0n && duel.status < DUEL_STATUS.EXPIRED
      ? deadline > head
        ? deadline - head
        : 0n
      : 0n;

  console.log(`\n=== Duel Expiration — Detailed Verification ===`);
  console.log(`Vault:              ${VAULT}`);
  console.log(`Current head:       ${head}`);
  console.log(`duelExpirationBlocks: ${windowBlocks} ${windowBlocks === 0n ? '(DISABLED)' : ''}`);
  console.log('');

  console.log(`Duel #${duelId}:`);
  console.log(`  status:      ${statusStr} (${duel.status})`);
  console.log(`  player1:     ${truncAddr(duel.player1)} (${duel.player1})`);
  console.log(`  player2:     ${truncAddr(duel.player2)} (${duel.player2})`);
  console.log(`  amount:      ${formatUnits(duel.amount, 6)} USDC`);
  console.log(`  gameType:    ${duel.gameType}`);
  console.log(`  tier:        ${duel.tier}`);
  console.log(`  createdBlock: ${duel.createdBlock}`);
  console.log(`  deadline:     ${deadline}  (createdBlock + windowBlocks)`);
  console.log(`  blocksSince:  ${head - duel.createdBlock}`);
  console.log(`  blocksRemaining: ${blocksRemaining}`);
  console.log(`  eligible:     ${eligible.eligible}`);
  console.log(`  reason:       ${eligible.reason}`);

  if (duel.status === DUEL_STATUS.NONE) {
    console.log(`\n  → This duel slot is empty (NONE).`);
  }

  if (eligible.eligible) {
    console.log(`\n  ⚠ This duel IS eligible for expireDuel().`);
    if (windowBlocks === 0n) {
      console.log(
        `  ⚠ However, windowBlocks=0 means expireDuel() WILL REVERT (DuelExpirationNotSeeded).`,
      );
    }
  }
  console.log('');
}

/* ------------------------------------------------------------------ */
/*  Mode: execute                                                     */
/* ------------------------------------------------------------------ */

async function modeExecute(
  client: ReturnType<typeof createPublicClient>,
  walletClient: ReturnType<typeof createWalletClient>,
  duelId: bigint,
): Promise<void> {
  const counter: bigint = await client.readContract({
    address: VAULT,
    abi: DUEL_ABI,
    functionName: 'duelCounter',
  });

  const windowBlocks: bigint = await client.readContract({
    address: VAULT,
    abi: DUEL_ABI,
    functionName: 'duelExpirationBlocks',
  });

  const head = await client.getBlockNumber();

  // Guard: --duel is required
  if (!duelId || duelId <= 0n) {
    console.error(`\nERROR: --execute requires --duel <id>. Got: ${duelId}\n`);
    process.exit(1);
  }

  // Guard: duel must exist
  if (duelId > counter) {
    console.error(
      `\nERROR: Duel #${duelId} does not exist (duelCounter=${counter}). Cannot execute.\n`,
    );
    process.exit(1);
  }

  // Guard: window must be > 0
  if (windowBlocks === 0n) {
    console.error(
      `\nERROR: Expiration window is 0 (DISABLED). expireDuel() will revert with DuelExpirationNotSeeded. Refusing to send.\n`,
    );
    process.exit(1);
  }

  const duel = await readDuel(client, duelId);

  if (duel === null || duel.status === DUEL_STATUS.NONE) {
    console.error(`\nERROR: Cannot read duel #${duelId} — slot is empty or corrupted.\n`);
    process.exit(1);
  }

  // Guard: must be ACTIVE
  if (duel.status !== DUEL_STATUS.ACTIVE) {
    console.error(
      `\nERROR: Duel #${duelId} is ${duelStatusName(duel.status)}, not ACTIVE. Cannot execute expireDuel().\n`,
    );
    process.exit(1);
  }

  // Guard: must be eligible (deadline reached)
  const eligible = isExpirationEligible({
    status: duel.status,
    createdBlock: duel.createdBlock,
    windowBlocks,
    currentBlock: head,
  });

  if (!eligible.eligible) {
    console.error(`\nERROR: Duel #${duelId} is NOT eligible: ${eligible.reason}\n`);
    process.exit(1);
  }

  console.log(`\n=== Executing expireDuel(#${Number(duelId)}) ===`);
  console.log(`Caller:     ${walletClient.account?.address ?? 'unknown'}`);
  console.log(`Duel:       #${Number(duelId)} (ACTIVE, ${formatUnits(duel.amount, 6)} USDC)`);
  console.log(`Window:     ${windowBlocks} blocks`);
  console.log(`Deadline:   ${expirationDeadline(duel.createdBlock, windowBlocks)}`);
  console.log(`Head:       ${head}`);
  console.log('');

  // Pre-execution: print inDuel state
  console.log('Pre-execution state:');
  console.log(`  player1 inDuel: (check via contract)`);

  // Send transaction
  console.log(`\nSending expireDuel(${Number(duelId)})...`);
  // The walletClient is created with its account, but this helper receives the
  // client through a generic `ReturnType<typeof createWalletClient>` parameter,
  // so the account is passed explicitly to keep the call correctly typed
  // without a cast.
  const caller = walletClient.account;
  if (!caller) {
    console.error('No account configured on the wallet client — cannot send the transaction.');
    process.exit(1);
  }

  const hash: Hex = await walletClient.writeContract({
    address: VAULT,
    abi: DUEL_ABI,
    functionName: 'expireDuel',
    args: [duelId],
    chain: saigon,
    account: caller,
  });

  console.log(`Tx hash: ${hash}`);

  // Wait for receipt
  console.log(`Waiting for receipt...`);
  const receipt = await client.waitForTransactionReceipt({ hash });

  console.log(`Block:      ${receipt.blockNumber}`);
  console.log(`Gas used:   ${receipt.gasUsed}`);
  console.log(`Status:     ${receipt.status}`);

  // Guard: receipt.status must be success
  if (receipt.status !== 'success') {
    console.error(`\nERROR: Transaction reverted (status=${receipt.status}). Hash: ${hash}\n`);
    process.exit(1);
  }

  // VERIFY: parse DuelExpired event from logs
  console.log('\nVerifying DuelExpired event...');

  try {
    const parsedEvents = parseEventLogs({
      abi: [
        ...DUEL_ABI,
        {
          anonymous: false,
          inputs: [{ name: 'duelId', type: 'uint256', indexed: true }],
          name: 'DuelExpired',
          type: 'event',
        },
      ] as const,
      logs: receipt.logs,
    });

    const duelExpiredEvents = parsedEvents.filter(
      (e): e is (typeof parsedEvents)[number] & { eventName: 'DuelExpired' } =>
        e.eventName === DUEL_EXPIRED_EVENT_NAME,
    );

    if (duelExpiredEvents.length === 0) {
      console.error(
        `\nERROR: No DuelExpired event found in tx logs! ` +
          `This is a critical discrepancy — the tx succeeded but the expected event is missing.\n`,
      );
      process.exit(1);
    }

    console.log(
      `  Event found: DuelExpired(duelId=${(duelExpiredEvents[0].args as { duelId?: bigint })?.duelId ?? '??'})`,
    );
  } catch (parseErr) {
    console.error(
      `\nERROR: Failed to parse event logs — ${parseErr instanceof Error ? parseErr.message : parseErr}. ` +
        `This is a critical discrepancy.\n`,
    );
    process.exit(1);
  }

  // VERIFY: re-read duel status — must be EXPIRED
  console.log('\nRe-reading duel status...');
  const postDuel = await readDuel(client, duelId);

  if (postDuel === null) {
    console.error(`\nERROR: Post-transaction duel read returned null (corrupted state).\n`);
    process.exit(1);
  }

  console.log(`  Post-status: ${duelStatusName(postDuel.status)} (${postDuel.status})`);

  if (postDuel.status !== DUEL_STATUS.EXPIRED) {
    console.error(
      `\nERROR: Expected status EXPIRED (4), got ${duelStatusName(postDuel.status)} (${postDuel.status}). ` +
        `Transaction succeeded but state is wrong.\n`,
    );
    process.exit(1);
  }

  console.log(`\n=== SUCCESS: Duel #${duelId} expired. Both players refunded. ===`);
  console.log(`  Refund: ${formatUnits(duel.amount, 6)} USDC × 2 (full, no fee)`);
  console.log('');
}

/* ------------------------------------------------------------------ */
/*  Main                                                              */
/* ------------------------------------------------------------------ */

async function main(): Promise<void> {
  const { mode, duelId } = args();

  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });

  if (mode === 'scan') {
    await modeScan(publicClient);
  } else if (mode === 'duel') {
    if (!duelId || duelId <= 0n) {
      console.error('ERROR: --duel requires a positive integer ID.\n');
      process.exit(1);
    }
    await modeDuel(publicClient, duelId);
  } else if (mode === 'execute') {
    const pk = process.env.DEPLOYER_PRIVATE_KEY;
    if (!pk) {
      console.error('ERROR: DEPLOYER_PRIVATE_KEY not set in environment.\n');
      console.error('The --execute mode requires the operator key to sign the expireDuel() tx.\n');
      process.exit(1);
    }

    if (!duelId || duelId <= 0n) {
      console.error('ERROR: --execute requires --duel <id>.\n');
      process.exit(1);
    }

    const account = privateKeyToAccount(pk as `0x${string}`);
    const walletClient = createWalletClient({
      account,
      chain: saigon,
      transport: http(rpcUrl),
    });

    await modeExecute(publicClient, walletClient, duelId);
  }
}

main().catch((err) => {
  console.error('\nExecution failed:', err);
  process.exit(1);
});
