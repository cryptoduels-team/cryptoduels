/**
 * End-to-end: a real player, through the deployed worker, to a real duel on chain.
 *
 * This is the check that the whole skill-classification work exists for. The unit
 * tests prove the module reads the chain; this proves the running system does it:
 * a player connects to the production worker, authenticates with SIWE, joins the
 * matchmaking queue, and the bot answers. The duel that comes out of it is then
 * read back from the chain, and its frozen classification is checked.
 *
 * What it proves, and what it does not:
 *   - PROVES: the worker accepts a real SIWE session, admits a player into a queue,
 *     matches it against the bot, creates the duel on chain, and the duel carries
 *     the classification the chain froze.
 *   - DOES NOT PROVE: the frontend renders it, nor that a skill duel settles through
 *     play. Those need a browser and a game session respectively.
 *
 * Usage (from the repo root):
 *   set PRIVATE_KEY_PLAYER_A=0x...
 *   set WORKER_WS_URL=wss://worker-production-93ca.up.railway.app
 *   set VAULT_ADDRESS=0x...
 *   node --import tsx contracts/scripts/e2e/worker-flow-saigon.ts
 *
 * The private key is read from the environment, never from argv, so it cannot leak
 * through the process list.
 */

import { createPublicClient, http, parseUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { WebSocket } from 'ws';

const WS_URL = process.env.WORKER_WS_URL ?? 'wss://worker-production-93ca.up.railway.app';
const RPC_URL = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
const VAULT = process.env.VAULT_ADDRESS as `0x${string}` | undefined;
const CHAIN_ID = 202601;
/** Chess is a skill game: the classification under test. */
const GAME_TYPE = 3;
/** Tier 1 (Nano) — 1 USDC, the cheapest way to exercise the whole flow. */
const TIER = 1;
const DOMAIN = 'cryptoduels.gg';
const URI = 'https://cryptoduels.gg';

const TIMEOUT_MS = 90_000;

/** The queue:join payload the worker validates. */
const QUEUE_JOIN_SCHEMA_HINT = { type: 'queue:join', payload: { tier: TIER, gameType: GAME_TYPE } };

interface ServerMsg {
  type: string;
  nonce?: string;
  payload?: Record<string, unknown>;
}

function fail(message: string): never {
  console.error(`[e2e] FAIL: ${message}`);
  process.exit(1);
}

function log(step: string, detail = ''): void {
  console.log(`[e2e] ${step}${detail ? ` — ${detail}` : ''}`);
}

/**
 * Build an EIP-4361 message by hand.
 *
 * The `siwe` package is not a dependency of this workspace, and the message is
 * small enough to write out: the fields the worker verifies are address, domain,
 * uri, version, nonce, chainId, issuedAt and expirationTime.
 */
function buildSiweMessage(params: {
  address: `0x${string}`;
  nonce: string;
  issuedAt: string;
  expirationTime: string;
}): string {
  return [
    `${DOMAIN} wants you to sign in with your Ethereum account:`,
    params.address,
    '',
    'Sign in to CryptoDuels. This request will not trigger a blockchain transaction or cost any gas.',
    `URI: ${URI}`,
    'Version: 1',
    `Chain ID: ${CHAIN_ID}`,
    `Nonce: ${params.nonce}`,
    `Issued At: ${params.issuedAt}`,
    `Expiration Time: ${params.expirationTime}`,
  ].join('\n');
}

async function main(): Promise<void> {
  if (!VAULT) fail('VAULT_ADDRESS is required');
  const pk = process.env.PRIVATE_KEY_PLAYER_A as `0x${string}` | undefined;
  if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk))
    fail('PRIVATE_KEY_PLAYER_A is required (0x + 64 hex)');

  const account = privateKeyToAccount(pk);
  const client = createPublicClient({ transport: http(RPC_URL) });

  log('conectando', WS_URL);
  // The worker rejects a WS upgrade without a known Origin (CSWSH prevention), so the
  // client has to present one of the allowed origins, exactly as a browser would.
  const ws = new WebSocket(WS_URL, { headers: { origin: URI } });

  const seen: string[] = [];
  let duelId: bigint | undefined;
  let opponent: string | undefined;

  const done = new Promise<{ ok: true }>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`timeout after ${TIMEOUT_MS} ms; messages seen: ${seen.join(', ')}`));
    }, TIMEOUT_MS);

    ws.on('open', () => log('ws abierto'));

    ws.on('message', (raw: Buffer) => {
      let msg: ServerMsg;
      try {
        msg = JSON.parse(raw.toString()) as ServerMsg;
      } catch {
        return;
      }
      seen.push(msg.type);

      if (msg.type === 'nonce' && msg.nonce) {
        const issuedAt = new Date().toISOString();
        const expirationTime = new Date(Date.now() + 5 * 60_000).toISOString();
        const message = buildSiweMessage({
          address: account.address,
          nonce: msg.nonce,
          issuedAt,
          expirationTime,
        });
        void account.signMessage({ message }).then((signature) => {
          log('nonce recibido, firmando SIWE');
          ws.send(
            JSON.stringify({
              v: 1,
              type: 'auth:siwe',
              payload: { message, signature },
            }),
          );
        });
        return;
      }

      if (msg.type === 'auth:ok' || msg.type === 'auth:success') {
        log('autenticado', account.address);
        ws.send(JSON.stringify(QUEUE_JOIN_SCHEMA_HINT));
        return;
      }

      if (msg.type === 'queue:joined') {
        log('en cola', `tier=${TIER} gameType=${GAME_TYPE} (ajedrez)`);
        return;
      }

      if (msg.type === 'match:found') {
        const p = msg.payload ?? {};
        duelId = typeof p.duelId === 'string' ? BigInt(p.duelId) : (p.duelId as bigint | undefined);
        opponent = typeof p.opponent === 'string' ? p.opponent : undefined;
        log('duelo encontrado', `duelId=${duelId?.toString() ?? '?'} rival=${opponent ?? '?'}`);
        clearTimeout(timer);
        resolve({ ok: true });
        return;
      }

      if (msg.type === 'error') {
        log('error del servidor', JSON.stringify(msg.payload ?? {}));
      }
    });

    ws.on('error', (err: Error) => {
      clearTimeout(timer);
      reject(err);
    });
    ws.on('close', (code: number, reason: Buffer) => {
      clearTimeout(timer);
      reject(new Error(`ws closed ${code} ${reason.toString()}`));
    });
  });

  try {
    await done;
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }

  if (duelId === undefined) fail('match:found arrived without a duelId');

  // Read the duel back from the chain. The worker announcing a match is not
  // proof that the duel exists or that it was classified as the contract froze it.
  const abi = [
    {
      name: 'duels',
      type: 'function',
      stateMutability: 'view',
      inputs: [{ name: '', type: 'uint256' }],
      outputs: [
        { name: 'player1', type: 'address' },
        { name: 'player2', type: 'address' },
        { name: 'amount', type: 'uint256' },
        { name: 'gameType', type: 'uint8' },
        { name: 'tier', type: 'uint8' },
        { name: 'status', type: 'uint8' },
        { name: 'createdBlock', type: 'uint256' },
        { name: 'vrfRequestHash', type: 'bytes32' },
        { name: 'drawSeed', type: 'uint256' },
        { name: 'drawSeedStored', type: 'bool' },
        { name: 'feeBpsAtMatch', type: 'uint16' },
        { name: 'skillAtMatch', type: 'uint8' },
      ],
    },
  ] as const;

  const duel = await client.readContract({
    address: VAULT,
    abi,
    functionName: 'duels',
    args: [duelId],
  });

  const [player1, player2, amount, gameType, tier, status, , vrfHash, , , feeBps, skillAtMatch] =
    duel;

  console.log('');
  console.log('  duel en cadena');
  console.log(`    id            ${duelId}`);
  console.log(`    jugadores     ${player1} / ${player2}`);
  console.log(`    tipo          ${gameType} (3 = ajedrez)`);
  console.log(`    tier          ${tier}`);
  console.log(`    importe       ${formatUsdc(amount)} USDC por lado`);
  console.log(`    comision      ${feeBps} bps (${Number(feeBps) / 100}%) congelada al emparejar`);
  console.log(`    estado        ${status} (1 = ACTIVE)`);
  console.log(
    `    VRF solicitado ${vrfHash === `0x${'0'.repeat(64)}` ? 'no (es de habilidad)' : 'si'}`,
  );
  console.log(`    skillAtMatch  ${skillAtMatch} (2 = skill, congelado)`);

  ws.close();

  // The assertions that make this a test rather than a report.
  const problems: string[] = [];
  if (gameType !== GAME_TYPE) problems.push(`gameType ${gameType} != ${GAME_TYPE}`);
  if (tier !== TIER) problems.push(`tier ${tier} != ${TIER}`);
  if (status !== 1) problems.push(`status ${status} != ACTIVE`);
  if (skillAtMatch !== 2) {
    problems.push(
      `skillAtMatch ${skillAtMatch} != 2 — el duel no lleva la clasificación congelada`,
    );
  }
  if (vrfHash !== `0x${'0'.repeat(64)}`) {
    problems.push('un duel de habilidad no debe pedir aleatoriedad');
  }
  if (
    player1.toLowerCase() !== account.address.toLowerCase() &&
    player2.toLowerCase() !== account.address.toLowerCase()
  ) {
    problems.push('el jugador no aparece en el duelo');
  }

  if (problems.length > 0) {
    console.log('');
    for (const p of problems) console.error(`  ✗ ${p}`);
    fail(`${problems.length} comprobaciones fallaron`);
  }

  console.log('');
  console.log('  ✓ el flujo completo funciona contra el worker desplegado');
  console.log('  ✓ el duelo lleva la clasificación congelada por el contrato');
  process.exit(0);
}

function formatUsdc(value: bigint): string {
  const s = (value / 1_000_000n).toString();
  return s;
}

void parseUnits; // kept for callers that build amounts; not used in this flow

main().catch((err: unknown) => {
  console.error('[e2e] FAIL:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
