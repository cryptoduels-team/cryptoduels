/**
 * T5-B — Attested settlement consensus e2e against PRODUCTION Saigon + Railway worker.
 *
 * Proves the full permissionless settlement path (odd/tasks/permissionless-settlement.md T5):
 *   1. Two real Saigon wallets create a chess duel through the queue path
 *      (enterQueue ×2 → createDuelFromQueue) — the player-created duel (ADR-0036).
 *   2. Both wallets authenticate to the production worker (Railway) via SIWE over WS.
 *   3. Both players send `settle:report` (agreement on the winner) — consensus.
 *   4. The worker signs the EIP-712 attestation with the ATTESTOR key and submits
 *      `settleSkillDuel` on-chain.
 *   5. `SkillDuelResolved` is observed on-chain via the attested path.
 *
 * The SLI invariant this run must not trip: no `settle:submission_dropped`
 * (missing_replay_hash) — the controller's replayHash fallback must produce a
 * non-zero hash. This script asserts the on-chain event exists, which is the
 * hard negative of that counter.
 *
 * RUN (from repo root):
 *   node --env-file=contracts/.env --env-file=.env.integration.saigon.secrets \
 *     --import tsx contracts/scripts/e2e/settle-consensus-saigon.ts
 *
 * Env: PRIVATE_KEY_PLAYER_A, PRIVATE_KEY_PLAYER_B (players), plus DEPLOYER for funding.
 * Optional: E2E_WS_URL (default wss://worker-production-93ca.up.railway.app),
 *           E2E_TIER (default 1).
 *
 * Exit codes: 0 = settled attested; 1 = assertion failed; 2 = setup refused.
 */
import 'dotenv/config';
import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
import {
  VAULT_DUELS_FRAGMENT,
  VAULT_QUEUE_READ_FRAGMENTS,
  VAULT_QUEUE_WRITE_FRAGMENTS,
  VAULT_READ_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  formatUnits,
  type Hex,
  http,
  keccak256,
  parseAbi,
  toHex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import WebSocket from 'ws';

const SAIGON = ADDRESSES.saigon;
const VAULT = SAIGON.vault as Address;
const CHAIN_ID = 202601;
const RPC = process.env.RONIN_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';

// Minimal chain def — viem's writeContract keys the account/nonce on (address, chainId).
const SAIGON_CHAIN = {
  id: CHAIN_ID,
  name: 'Ronin Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
} as const;
const WS_URL = process.env.E2E_WS_URL ?? 'wss://worker-production-93ca.up.railway.app';
const TIER = Number(process.env.E2E_TIER ?? 1) as 1 | 2 | 3;

// Chess (skill) — the game type whose normal resolution path is the worker
// resolver; consensus settlement is its recovery path and the thing under test.
const GAME_CHESS = 3 as const;

function die(msg: string, code = 1): never {
  console.error(`FAIL: ${msg}`);
  process.exit(code);
}

function log(o: Record<string, unknown>): void {
  console.log(JSON.stringify(o));
}

const readAbi = [...VAULT_READ_FRAGMENTS] as const;
const queueReadAbi = VAULT_QUEUE_READ_FRAGMENTS;
const queueWriteAbi = VAULT_QUEUE_WRITE_FRAGMENTS;

const duelEventsAbi = parseAbi([
  'event DuelCreated(uint256 indexed duelId, address indexed p1, address indexed p2, uint8 gameType, uint8 tierId, uint256 amount)',
  'event SkillDuelResolved(uint256 indexed duelId, address indexed winner, bytes32 replayHash, uint8 gameType, uint256 prize, uint256 fee)',
]);

const ercAbi = parseAbi(['function balanceOf(address) view returns (uint256)']);

// ── Setup ────────────────────────────────────────────────────────────────────

function requirePk(name: string): Hex {
  const v = process.env[name];
  if (!v?.startsWith('0x') || v.length !== 66) {
    die(`${name} missing (populate .env.integration.saigon.secrets)`, 2);
  }
  return v as Hex;
}

const pkA = requirePk('PRIVATE_KEY_PLAYER_A');
const pkB = requirePk('PRIVATE_KEY_PLAYER_B');
const accountA = privateKeyToAccount(pkA);
const accountB = privateKeyToAccount(pkB);

const publicClient = createPublicClient({ transport: http(RPC) });
const walletA = createWalletClient({
  account: accountA,
  chain: SAIGON_CHAIN,
  transport: http(RPC),
});
const walletB = createWalletClient({
  account: accountB,
  chain: SAIGON_CHAIN,
  transport: http(RPC),
});

async function main(): Promise<void> {
  log({
    action: 'e2e_plan',
    vault: VAULT,
    ws: WS_URL,
    tier: TIER,
    game: GAME_CHESS,
    playerA: accountA.address,
    playerB: accountB.address,
  });

  const chainId = await publicClient.getChainId();
  if (chainId !== CHAIN_ID) die(`wrong chain: ${chainId}`, 2);

  const tier = await publicClient.readContract({
    address: VAULT,
    abi: readAbi,
    functionName: 'tiers',
    args: [TIER],
  });
  const entry = tier[0];
  if (!tier[2]) die(`tier ${TIER} not active`, 2);
  log({ action: 'e2e_tier', amount: entry.toString(), feeBps: tier[1].toString() });

  // ── Pre-checks: clean any live queue entry from a previous run (leaveQueue
  // refunds the stake — never pausable) and reject if a player is inDuel. ────
  for (const [label, addr, w] of [
    ['A', accountA.address, walletA],
    ['B', accountB.address, walletB],
  ] as const) {
    if (
      await publicClient.readContract({
        address: VAULT,
        abi: readAbi,
        functionName: 'inDuel',
        args: [addr],
      })
    ) {
      die(`${label} is already inDuel — settle the stuck duel first`, 2);
    }
    const staleEntry = await publicClient.readContract({
      address: VAULT,
      abi: queueReadAbi,
      functionName: 'queueEntryOf',
      args: [addr],
    });
    if (staleEntry.amount > 0n) {
      const h = await w.writeContract({
        address: VAULT,
        abi: queueWriteAbi,
        functionName: 'leaveQueue',
      });
      const r = await publicClient.waitForTransactionReceipt({ hash: h });
      if (r.status !== 'success') die(`leaveQueue reverted (${label}): ${h}`);
      log({
        action: 'e2e_stale_entry_left',
        player: label,
        refunded: staleEntry.amount.toString(),
        txHash: h,
      });
    }
  }

  // ── Connect both WS clients and authenticate via SIWE ─────────────────────
  type Session = {
    ws: WebSocket;
    nonce: Promise<string>;
    authed: Promise<void>;
    messages: Array<{ type: string; payload: Record<string, unknown> }>;
    send: (o: unknown) => void;
    label: string;
  };

  function connect(label: string, address: Address, pk: Hex): Session {
    // Origin header required by the worker's CSWSH upgrade gate — 'http://localhost:3000'
    // is in the production ALLOWED_ORIGINS and its hostname matches the SIWE domain below.
    const ws = new WebSocket(WS_URL, { origin: 'http://localhost:3000' });
    let nonceResolve: (v: string) => void = () => {};
    let authResolve: () => void = () => {};
    let authReject: (e: Error) => void = () => {};
    const session: Session = {
      ws,
      label,
      nonce: new Promise((r) => (nonceResolve = r)),
      authed: new Promise((res, rej) => {
        authResolve = res;
        authReject = rej;
      }),
      messages: [],
      send: (o) => ws.send(JSON.stringify(o)),
    };

    ws.on('open', () => {
      // nothing — nonce arrives first
    });
    ws.on('message', async (data) => {
      const msg = JSON.parse(String(data)) as {
        type: string;
        payload?: Record<string, unknown>;
        nonce?: string;
      };
      session.messages.push({
        type: msg.type,
        payload: (msg.payload ?? {}) as Record<string, unknown>,
      });
      if (msg.type === 'nonce') {
        // The nonce frame is a bare `{ type, nonce }` — no payload envelope.
        nonceResolve((msg.nonce ?? msg.payload?.nonce) as string);
      }
      if (msg.type === 'auth:success') {
        authResolve();
      }
      if (msg.type === 'error') {
        log({ action: 'e2e_ws_error', address, payload: msg.payload });
      }
    });
    ws.on('error', (err) => {
      authReject(err instanceof Error ? err : new Error(String(err)));
    });

    void session.nonce.then(async (nonce) => {
      // SIWE message mirroring ws-siwe-auth.ts (domain/uri must satisfy the
      // worker's SIWE_DOMAINS / ALLOWED_ORIGINS — localhost:3000 is allowlisted).
      const { createSiweMessage } = await import('viem/siwe');
      const { signMessage } = await import('viem/actions');
      const messageStr = createSiweMessage({
        domain: 'localhost:3000',
        address,
        chainId: CHAIN_ID,
        uri: 'http://localhost:3000',
        version: '1',
        statement: 'Inicia sesión en CryptoDuels',
        nonce,
        expirationTime: new Date(Date.now() + 5 * 60 * 1000),
      });
      const client = createWalletClient({
        account: privateKeyToAccount(pk),
        chain: SAIGON_CHAIN,
        transport: http(RPC),
      });
      const signature = await signMessage(client, { message: messageStr });
      session.send({ type: 'auth:siwe', payload: { message: messageStr, signature } });
    });

    return session;
  }

  const sA = connect('A', accountA.address, pkA);
  const sB = connect('B', accountB.address, pkB);
  await Promise.all([sA.authed, sB.authed]);
  log({ action: 'e2e_ws_authed', both: true });

  // ── On-chain: enterQueue (both) ───────────────────────────────────────────
  for (const [label, w] of [
    ['A', walletA],
    ['B', walletB],
  ] as const) {
    const h = await w.writeContract({
      address: VAULT,
      abi: queueWriteAbi,
      functionName: 'enterQueue',
      // Literal-tuple form: viem's WriteContract overloads key the payable/
      // no-value branch off the literal arg types.
      args: [GAME_CHESS, TIER] as [typeof GAME_CHESS, typeof TIER],
    });
    const r = await publicClient.waitForTransactionReceipt({ hash: h });
    if (r.status !== 'success') die(`enterQueue reverted (${label}): ${h}`);
    log({ action: 'e2e_queue_entered', player: label, txHash: h });
  }

  // ── WS: queue:join — A first, B one second later ───────────────────────────
  // The dynamic rating window (lichess-pool-study §5) widens only with the
  // anchor's wait (MM_WIDEN_RATE=2 pts/s, default window small). A and B's
  // ELO gap (32 pts after duel 28) exceeds the early window, so the bot may
  // pair A first. The bot's commit proposal expires after 45s; the pending
  // sweeper then re-queues A with its ORIGINAL joinedAt score, whose wait
  // widens A's window past 32 — B's fresh queue:join then pairs A+B (the
  // payload's `opponent` field lets us verify the partner before committing).
  sA.send({ type: 'queue:join', payload: { tier: TIER, gameType: GAME_CHESS } });
  await new Promise((r) => setTimeout(r, 1_000));
  sB.send({ type: 'queue:join', payload: { tier: TIER, gameType: GAME_CHESS } });

  const waitFor = async (
    s: Session,
    type: string,
    timeoutMs: number,
  ): Promise<Record<string, unknown>> => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = s.messages.find((m) => m.type === type);
      if (found) return found.payload;
      if (Date.now() > deadline) {
        // Timeout: throw (not die) so the caller's catch can dump the transcript.
        throw new Error(`timeout waiting ${type} (player ${s.label})`);
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  };

  // Wait for a commit_required naming the CORRECT opponent. The worker
  // lowercases addresses in payloads — compare case-insensitively. With the
  // FIFO kill switch (MM_WIDEN_CAP=0) the tick pairs A+B in ~1s; no re-join
  // pings needed (each re-join after the proposal expires fires a new bot
  // timer and can create a spurious B+bot pairing).
  const opponentOf = (s: Session, addr: Address): Record<string, unknown> | null =>
    s.messages.find(
      (m) =>
        m.type === 'match:commit_required' &&
        typeof m.payload.opponent === 'string' &&
        m.payload.opponent.toLowerCase() === addr.toLowerCase(),
    )?.payload ?? null;

  let commitB: Record<string, unknown> | null = null;
  let commitA: Record<string, unknown> | null = null;
  const pairingDeadline = Date.now() + 60_000;
  while (Date.now() < pairingDeadline) {
    commitA = opponentOf(sA, accountB.address);
    commitB = opponentOf(sB, accountA.address);
    if (commitA && commitB) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  if (!commitA || !commitB) {
    log({ action: 'e2e_join_transcript_A', messages: sA.messages.map((m) => m.type) });
    log({ action: 'e2e_join_transcript_B', messages: sB.messages.map((m) => m.type) });
    die('no commit_required pairing A+B within 60s', 1);
  }
  log({
    action: 'e2e_commit_required',
    roleA: commitA.role as string,
    roleB: commitB.role as string,
  });

  // ── Player A creates the duel from both entries (first-creator-wins) ─────
  const createHash = await walletA.writeContract({
    address: VAULT,
    abi: queueWriteAbi,
    functionName: 'createDuelFromQueue',
    args: [accountA.address, accountB.address, GAME_CHESS, TIER] as [
      Address,
      Address,
      typeof GAME_CHESS,
      typeof TIER,
    ],
  });
  const createReceipt = await publicClient.waitForTransactionReceipt({ hash: createHash });
  if (createReceipt.status !== 'success') die(`createDuelFromQueue reverted: ${createHash}`);
  const created = createReceipt.logs
    .map((l) => {
      try {
        return decodeEventLog({ abi: duelEventsAbi, data: l.data, topics: l.topics });
      } catch {
        return null;
      }
    })
    .find((e): e is NonNullable<typeof e> => e !== null && e.eventName === 'DuelCreated');
  if (!created || !('duelId' in created.args)) die('no DuelCreated event', 1);
  const duelId = created.args.duelId as bigint;
  log({ action: 'e2e_duel_created', duelId: duelId.toString(), txHash: createHash });

  // Entries consumed.
  for (const addr of [accountA.address, accountB.address]) {
    const e = await publicClient.readContract({
      address: VAULT,
      abi: queueReadAbi,
      functionName: 'queueEntryOf',
      args: [addr],
    });
    if (e.amount > 0n) die('entry not consumed', 1);
  }

  // Wait until the worker's EventProcessor has seen DuelCreated and started
  // the chess game — the settlement controller's guard requires the duel in
  // duelState (4040 DUEL_NOT_FOUND otherwise). chess:game_start is the signal.
  await Promise.all([
    waitFor(sA, 'chess:game_start', 60_000),
    waitFor(sB, 'chess:game_start', 60_000),
  ]);
  log({ action: 'e2e_game_started', duelId: duelId.toString() });

  // ── Consensus: both report their outcome (agreement on winner = player A) ──
  // A proposes 'won' WITH an explicit replayHash (first-tap-locks: the record
  // keeps the proposer's hash); B confirms 'lost' — agreement → the worker
  // signs the EIP-712 attestation and submits settleSkillDuel on-chain.
  // The hash is arbitrary non-zero bytes32 for this e2e: the contract requires
  // non-zero, and the consensus layer owns whatever the players agreed on (the
  // real chess resolver normally supplies it server-side via the draw-seed
  // store; an ACTIVE game has none yet, so the explicit path is the designed
  // one for player-agreed settlement).
  const replayHash = `0x${keccak256(toHex('cryptoduels-t5b-consensus-e2e')).slice(2)}`;
  sA.send({
    type: 'settle:report',
    payload: { duelId: duelId.toString(), outcome: 'won', replayHash },
  });
  // Small gap so the proposal exists before the confirmer arrives.
  await new Promise((r) => setTimeout(r, 1_500));
  sB.send({ type: 'settle:report', payload: { duelId: duelId.toString(), outcome: 'lost' } });
  log({ action: 'e2e_reports_sent', duelId: duelId.toString() });

  // ── Wait for the on-chain attested settlement ─────────────────────────────
  const deadline = Date.now() + 180_000;
  let resolved: { txHash: Hex; winner: Address; replayHash: string } | null = null;
  while (Date.now() < deadline && resolved === null) {
    const logs = await publicClient.getContractEvents({
      address: VAULT,
      abi: duelEventsAbi,
      eventName: 'SkillDuelResolved',
      args: { duelId },
      fromBlock: createReceipt.blockNumber,
      toBlock: 'latest',
    });
    if (logs.length > 0) {
      const args = logs[0].args as { winner: Address; replayHash: string };
      resolved = {
        txHash: logs[0].transactionHash as Hex,
        winner: args.winner,
        replayHash: args.replayHash,
      };
    } else {
      await new Promise((r) => setTimeout(r, 2_000));
    }
  }
  if (resolved === null) {
    // Dump the WS transcripts for diagnosis, then fail.
    log({ action: 'e2e_transcript_A', messages: sA.messages.map((m) => m.type) });
    log({ action: 'e2e_transcript_B', messages: sB.messages.map((m) => m.type) });
    die('SkillDuelResolved never observed — consensus did not settle on-chain', 1);
  }

  const duels = await publicClient.readContract({
    address: VAULT,
    abi: [VAULT_DUELS_FRAGMENT] as const,
    functionName: 'duels',
    args: [duelId],
  });
  const status = duels[5] as number;
  const prize = await publicClient.readContract({
    address: VAULT,
    abi: ercAbi,
    functionName: 'balanceOf',
    args: [resolved.winner],
  });
  const consensusMsgs = [...sA.messages, ...sB.messages].filter(
    (m) => m.type === 'settle:consensus',
  );

  log({
    action: 'e2e_settled_attested',
    duelId: duelId.toString(),
    status,
    winner: resolved.winner,
    replayHash: resolved.replayHash,
    txHash: resolved.txHash,
    winnerVaultUsdc: formatUnits(prize, 6),
    consensusBroadcasts: consensusMsgs.length,
    submissionDropped: [...sA.messages, ...sB.messages].some(
      (m) => m.type === 'error' && m.payload && 'code' in m.payload,
    ),
  });

  if (status !== 3) die(`duel status ${status} — expected RESOLVED (3)`, 1);
  log({ action: 'e2e_pass' });

  sA.ws.close();
  sB.ws.close();
  process.exit(0);
}

main().catch((err) => {
  die(err instanceof Error ? err.message : String(err), 1);
});
