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
  type DuelRead,
  duelStatusName,
  expirationDeadline,
  formatDuelReportLine,
  isEmptyDuelSlot,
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

/**
 * Read a single duel from the contract.
 *
 * Returns a discriminated union so RPC failures are never confused
 * with a missing duel slot (fund-safety: unreadable != clean).
 */
async function readDuel(
  client: ReturnType<typeof createPublicClient>,
  id: bigint,
): Promise<DuelRead> {
  try {
    const result = await client.readContract({
      address: VAULT,
      abi: DUEL_ABI,
      functionName: 'duels',
      args: [id],
    });

    const raw = {
      player1: result[0] as Address,
      player2: result[1] as Address,
      amount: result[2] as bigint,
      gameType: result[3] as number,
      tier: result[4] as number,
      status: result[5] as number,
      createdBlock: result[6] as bigint,
      vrfRequestHash: result[7] as Hex,
    };

    if (isEmptyDuelSlot(raw)) {
      return { kind: 'missing' };
    }

    return {
      kind: 'ok',
      duel: {
        status: raw.status,
        amount: raw.amount,
        player1: raw.player1,
      },
    };
  } catch (err) {
    const reason =
      err instanceof Error && err.message ? err.message.slice(0, 200) : String(err).slice(0, 200);
    return { kind: 'error', reason };
  }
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
  const errorIds: { id: number; reason: string }[] = [];

  /** Full struct from a successful read — stored alongside each result. */
  interface FullDuel {
    player1: Address;
    player2: Address;
    amount: bigint;
    gameType: number;
    tier: number;
    status: number;
    createdBlock: bigint;
  }

  // One batched read for the whole range (fallback: per-duel reads).
  // Collects full structs alongside each result so the report line
  // has everything it needs without a second RPC call.
  const allDuels: { result: DuelRead; full: FullDuel | null }[] = [];
  const batchSize: bigint = 200n;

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
        const id = start + BigInt(i);

        if (entry.status !== 'success') {
          const errMsg =
            (entry as { errorDescription?: string }).errorDescription ?? 'multicall entry failed';
          allDuels.push({ result: { kind: 'error', reason: errMsg }, full: null });
          errorIds.push({ id: Number(id), reason: errMsg });
          continue;
        }

        // viem returns readonly tuples with extra boolean flags — cast through
        // unknown to reach our expected shape.
        const r = entry.result as unknown as [
          Address,
          Address,
          bigint,
          number,
          number,
          number,
          bigint,
          Hex,
        ];

        const raw = {
          player1: r[0],
          player2: r[1],
          amount: r[2],
          gameType: r[3],
          tier: r[4],
          status: r[5],
          createdBlock: r[6],
        };

        if (isEmptyDuelSlot(raw)) {
          allDuels.push({ result: { kind: 'missing' }, full: null });
        } else {
          allDuels.push({
            result: { kind: 'ok', duel: { status: r[5], amount: r[2], player1: r[0] } },
            full: raw,
          });
        }
      }
    } catch {
      console.warn('  (multicall unavailable — falling back to one read per duel)');
      for (let id = start; id <= end; id++) {
        const result = await readDuel(client, id);
        if (result.kind === 'error') {
          allDuels.push({ result, full: null });
          errorIds.push({ id: Number(id), reason: result.reason });
        } else if (result.kind === 'ok') {
          const full = await _readFullDuel(client, id);
          allDuels.push({ result, full });
        } else {
          allDuels.push({ result, full: null });
        }
      }
    }
  }

  for (let i = 1n; i <= counter; i++) {
    const entry = allDuels[Number(i) - 1];

    if (entry.result.kind === 'error') {
      console.log(
        `  ${String(Number(i)).padStart(5)}  ERROR — ${entry.result.reason.slice(0, 80)}`,
      );
      continue;
    }

    if (entry.result.kind === 'missing' || !entry.full) {
      console.log(`  ${String(Number(i)).padStart(5)}  NONE (empty)`);
      continue;
    }

    const { full } = entry;
    const eligible = isExpirationEligible({
      status: full.status,
      createdBlock: full.createdBlock,
      windowBlocks: windowBlocksBn,
      currentBlock: head,
    });

    if (full.status === DUEL_STATUS.ACTIVE && eligible.eligible) {
      eligibleButNotExpired.push(Number(i));
    }

    console.log(
      formatDuelReportLine({
        id: Number(i),
        status: full.status,
        player1: full.player1,
        player2: full.player2,
        amount: full.amount,
        createdBlock: full.createdBlock,
        windowBlocks: windowBlocksBn,
        currentBlock: head,
      }),
    );
  }

  console.log(
    `\nSummary: ${eligibleButNotExpired.length} eligible ACTIVE duel(s) found (${eligibleButNotExpired.length > 0 ? `IDs: [${eligibleButNotExpired.join(', ')}]` : 'none'})`,
  );

  // If any read failed, we CANNOT assert that no duel is stuck.
  if (errorIds.length > 0) {
    console.error(
      `\nScan incomplete: ${errorIds.length} duel(s) could not be read — cannot assert that no duel is stuck.`,
    );
    console.error(`Failed IDs: [${errorIds.map((e) => e.id).join(', ')}]\n`);
    process.exit(1);
  }

  console.log('');
}

/** Read the full duel struct (separate from the classifier). */
async function _readFullDuel(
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
} | null> {
  try {
    const result = await client.readContract({
      address: VAULT,
      abi: DUEL_ABI,
      functionName: 'duels',
      args: [id],
    });
    return {
      player1: result[0] as Address,
      player2: result[1] as Address,
      amount: result[2] as bigint,
      gameType: result[3] as number,
      tier: result[4] as number,
      status: result[5] as number,
      createdBlock: result[6] as bigint,
    };
  } catch {
    return null;
  }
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

  const result = await readDuel(client, duelId);

  if (result.kind === 'error') {
    console.error(`\nERROR: Cannot read duel #${duelId} — RPC failure: ${result.reason}\n`);
    process.exit(1);
  }

  if (result.kind === 'missing') {
    console.error(`\nERROR: Duel #${duelId} does not exist (slot is empty).\n`);
    process.exit(1);
  }

  const { status } = result.duel;

  // Re-read full struct for display (the classifier already confirmed
  // this slot is inhabited, so this call should also succeed).
  const full = await _readFullDuel(client, duelId);
  if (!full) {
    console.error(`\nERROR: Inconsistent state — slot is inhabited but full read failed.\n`);
    process.exit(1);
  }

  const statusStr = duelStatusName(status);
  const deadline = expirationDeadline(full.createdBlock, windowBlocks);
  const eligible = isExpirationEligible({
    status,
    createdBlock: full.createdBlock,
    windowBlocks,
    currentBlock: head,
  });
  const blocksRemaining =
    windowBlocks > 0n && status < DUEL_STATUS.EXPIRED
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
  console.log(`  status:      ${statusStr} (${status})`);
  console.log(`  player1:     ${truncAddr(full.player1)} (${full.player1})`);
  console.log(`  player2:     ${truncAddr(full.player2)} (${full.player2})`);
  console.log(`  amount:      ${formatUnits(full.amount, 6)} USDC`);
  console.log(`  gameType:    ${full.gameType}`);
  console.log(`  tier:        ${full.tier}`);
  console.log(`  createdBlock: ${full.createdBlock}`);
  console.log(`  deadline:     ${deadline}  (createdBlock + windowBlocks)`);
  console.log(`  blocksSince:  ${head - full.createdBlock}`);
  console.log(`  blocksRemaining: ${blocksRemaining}`);
  console.log(`  eligible:     ${eligible.eligible}`);
  console.log(`  reason:       ${eligible.reason}`);

  if (status === DUEL_STATUS.NONE) {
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

  const result = await readDuel(client, duelId);

  // MUST refuse to send when the read failed — eligibility cannot be
  // proven from an unreadable state. Fund-safety: unreadable != eligible.
  if (result.kind === 'error') {
    console.error(
      `\nERROR: Cannot read duel #${duelId} — RPC failure: ${result.reason}. ` +
        `Cannot prove eligibility from an unreadable state. Refusing to send.\n`,
    );
    process.exit(1);
  }

  if (result.kind === 'missing') {
    console.error(`\nERROR: Duel #${duelId} does not exist (slot is empty).\n`);
    process.exit(1);
  }

  const { status } = result.duel;

  // Guard: must be ACTIVE
  if (status !== DUEL_STATUS.ACTIVE) {
    console.error(
      `\nERROR: Duel #${duelId} is ${duelStatusName(status)}, not ACTIVE. Cannot execute expireDuel().\n`,
    );
    process.exit(1);
  }

  // Read the full struct BEFORE the eligibility check: the guard needs the real
  // createdBlock. Passing 0n as a placeholder made the deadline equal to the
  // window itself, so on any live chain (head >> window) the guard passed
  // unconditionally — a CRITICAL false positive in a fund-moving tool (native
  // review R3-001).
  const full = await _readFullDuel(client, duelId);
  if (!full) {
    console.error(`\nERROR: Inconsistent state — slot is inhabited but full read failed.\n`);
    process.exit(1);
  }

  // Guard: must be eligible (deadline reached)
  const eligible = isExpirationEligible({
    status: full.status,
    createdBlock: full.createdBlock,
    windowBlocks,
    currentBlock: head,
  });

  if (!eligible.eligible) {
    console.error(`\nERROR: Duel #${duelId} is NOT eligible: ${eligible.reason}\n`);
    process.exit(1);
  }

  console.log(`\n=== Executing expireDuel(#${Number(duelId)}) ===`);
  console.log(`Caller:     ${walletClient.account?.address ?? 'unknown'}`);
  console.log(`Duel:       #${Number(duelId)} (ACTIVE, ${formatUnits(full.amount, 6)} USDC)`);
  console.log(`Window:     ${windowBlocks} blocks`);
  console.log(`Deadline:   ${expirationDeadline(full.createdBlock, windowBlocks)}`);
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

  if (postDuel.kind === 'error') {
    console.error(
      `\nERROR: Post-transaction read failed — ${postDuel.reason}. Cannot verify state.\n`,
    );
    process.exit(1);
  }

  if (postDuel.kind === 'missing') {
    console.error(`\nERROR: Post-transaction duel read returned missing (corrupted state).\n`);
    process.exit(1);
  }

  console.log(`  Post-status: ${duelStatusName(postDuel.duel.status)} (${postDuel.duel.status})`);

  if (postDuel.duel.status !== DUEL_STATUS.EXPIRED) {
    console.error(
      `\nERROR: Expected status EXPIRED (4), got ${duelStatusName(postDuel.duel.status)} (${postDuel.duel.status}). ` +
        `Transaction succeeded but state is wrong.\n`,
    );
    process.exit(1);
  }

  console.log(`\n=== SUCCESS: Duel #${duelId} expired. Both players refunded. ===`);
  console.log(`  Refund: ${formatUnits(full.amount, 6)} USDC × 2 (full, no fee)`);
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
