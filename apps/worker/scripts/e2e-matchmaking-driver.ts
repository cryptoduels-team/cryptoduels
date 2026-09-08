/**
 * E2E matchmaking driver — two WS players against the live Saigon worker.
 *
 * Flow: connect → nonce → SIWE auth → queue:join (tier 1, COIN_FLIP) →
 * match:pending → match:found → ack → duel:resolved (QA auto-fulfill).
 *
 * Usage: cd apps/worker && npx tsx scripts/e2e-matchmaking-driver.ts
 * Requires PRIVATE_KEY_PLAYER_A/B in Y:\cryptoduels\.env.integration.saigon.secrets.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import WebSocket from 'ws';

const saigon = {
  id: 202601,
  name: 'Saigon',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
} as const;

const WS_URL = process.env.E2E_WS_URL ?? 'wss://worker-production-93ca.up.railway.app';
const ORIGIN = 'https://cryptoduels.gg';
const SIWE_DOMAIN = 'cryptoduels.gg';
const CHAIN_ID = 202601;
const TIER = 1;
const GAME_TYPE = 0; // COIN_FLIP
const GLOBAL_TIMEOUT_MS = 150_000;

interface Step {
  player: string;
  step: string;
  ms: number;
  detail?: string;
}
const t0 = Date.now();
const steps: Step[] = [];
function record(player: string, step: string, detail?: string): void {
  steps.push({ player, step, ms: Date.now() - t0, detail });
  console.log(
    `[${String(Date.now() - t0).padStart(6)}ms] ${player} ${step}${detail ? ` — ${detail}` : ''}`,
  );
}

const secrets = Object.fromEntries(
  (
    readFileSync(
      resolve(import.meta.dirname ?? '.', '../../../.env.integration.saigon.secrets'),
      'utf8',
    )
      .split(/\r?\n/)
      .filter((l: string) => l.includes('=') && !l.startsWith('#')) as string[]
  ).map((l: string) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);

class Player {
  private ws!: WebSocket;
  private inbox: { type: string; [k: string]: unknown }[] = [];
  private waiters: { type: string; resolve: (m: Record<string, unknown>) => void }[] = [];
  readonly label: string;
  private wallet;

  constructor(label: string, pk: string) {
    this.label = label;
    this.wallet = createWalletClient({
      account: privateKeyToAccount((pk.startsWith('0x') ? pk : `0x${pk}`) as `0x${string}`),
      chain: saigon,
      transport: http(),
    });
  }

  connect(): Promise<void> {
    return new Promise((res, rej) => {
      this.ws = new WebSocket(WS_URL, { headers: { Origin: ORIGIN } });
      this.ws.on('open', () => res());
      this.ws.on('error', rej);
      this.ws.on('message', (raw: WebSocket.RawData) => {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        this.inbox.push(msg as { type: string });
        const w = this.waiters.findIndex((x) => x.type === msg.type);
        if (w >= 0) this.waiters.splice(w, 1)[0].resolve(msg);
      });
    });
  }

  send(obj: Record<string, unknown>): void {
    this.ws.send(JSON.stringify(obj));
  }

  waitFor(type: string, timeoutMs = 60_000): Promise<Record<string, unknown>> {
    const existing = this.inbox.find((m) => m.type === type);
    if (existing) return Promise.resolve(existing as Record<string, unknown>);
    return new Promise((res, rej) => {
      const timer = setTimeout(
        () => rej(new Error(`${this.label}: timeout waiting ${type}`)),
        timeoutMs,
      );
      this.waiters.push({
        type,
        resolve: (m) => {
          clearTimeout(timer);
          res(m);
        },
      });
    });
  }

  receivedTypes(): string[] {
    return this.inbox.map((m) => m.type);
  }

  address(): string {
    return this.wallet.account.address;
  }

  async authenticate(): Promise<void> {
    const nonceMsg = await this.waitFor('nonce');
    const nonce = nonceMsg.nonce as string;
    const now = new Date();
    const expiration = new Date(now.getTime() + 10 * 60_000);
    const message = [
      `${SIWE_DOMAIN} wants you to sign in with your Ethereum account:`,
      this.address(),
      '',
      'Sign in to CryptoDuels E2E',
      '',
      `URI: ${ORIGIN}`,
      'Version: 1',
      `Chain ID: ${CHAIN_ID}`,
      `Nonce: ${nonce}`,
      `Issued At: ${now.toISOString()}`,
      `Expiration Time: ${expiration.toISOString()}`,
    ].join('\n');
    const signature = await this.wallet.signMessage({ message });
    this.send({ type: 'auth:siwe', payload: { message, signature } });
    const ok = await this.waitFor('auth:success');
    record(
      this.label,
      'auth:success',
      `address=${String((ok.payload as { address?: string })?.address ?? this.address())}`,
    );
  }

  joinQueue(): void {
    this.send({
      type: 'queue:join',
      correlationId: crypto.randomUUID(),
      payload: { tier: TIER, gameType: GAME_TYPE },
    });
  }

  ack(correlationId: string): void {
    this.send({ type: 'ack', correlationId });
  }

  choose(duelId: string, requestId: string, choice: 'CARA' | 'CRUZ'): void {
    this.send({
      type: 'duel:choose',
      requestId,
      payload: { duelId, choice, timestamp: Date.now() },
    });
  }
}

async function run(): Promise<void> {
  const a = new Player('A', secrets.PRIVATE_KEY_PLAYER_A);
  const b = new Player('B', secrets.PRIVATE_KEY_PLAYER_B);
  const globalTimer = setTimeout(() => {
    console.error('\n=== E2E RESULT: FAILED (global timeout) ===');
    console.error('inbox A:', a.receivedTypes().join(', ') || '(empty)');
    console.error('inbox B:', b.receivedTypes().join(', ') || '(empty)');
    process.exit(1);
  }, GLOBAL_TIMEOUT_MS);
  try {
    await e2eFlow(a, b);
    clearTimeout(globalTimer);
    process.exit(0);
  } catch (err: unknown) {
    clearTimeout(globalTimer);
    console.error('\n=== E2E RESULT: FAILED ===');
    console.error(err instanceof Error ? err.message : err);
    console.error('inbox A:', a.receivedTypes().join(', ') || '(empty)');
    console.error('inbox B:', b.receivedTypes().join(', ') || '(empty)');
    process.exit(1);
  }
}

async function e2eFlow(a: Player, b: Player): Promise<void> {
  await Promise.all([a.connect(), b.connect()]);
  record('A+B', 'ws:connected', WS_URL);
  await Promise.all([a.authenticate(), b.authenticate()]);

  a.joinQueue();
  const joinedA = await a.waitFor('queue:joined');
  record(
    'A',
    'queue:joined',
    `position=${String((joinedA.payload as { position?: number }).position)}`,
  );

  await new Promise((r) => setTimeout(r, 1000));
  b.joinQueue();
  const joinedB = await b.waitFor('queue:joined');
  record(
    'B',
    'queue:joined',
    `position=${String((joinedB.payload as { position?: number }).position)}`,
  );

  const [pendingA] = await Promise.all([a.waitFor('match:pending'), b.waitFor('match:pending')]);
  record(
    'A+B',
    'match:pending',
    `gameType=${String((pendingA.payload as { gameType?: number }).gameType)} tier=${String((pendingA.payload as { tier?: number }).tier)}`,
  );

  const [foundA, foundB] = await Promise.all([a.waitFor('match:found'), b.waitFor('match:found')]);
  const pA = foundA.payload as {
    duelId?: string;
    opponent?: string;
    entryAmount?: string;
    correlationId?: string;
  };
  const pB = foundB.payload as {
    duelId?: string;
    opponent?: string;
    entryAmount?: string;
    correlationId?: string;
  };
  record(
    'A',
    'match:found',
    `duelId=${pA.duelId} opponent=${pA.opponent} entryAmount=${pA.entryAmount}`,
  );
  record(
    'B',
    'match:found',
    `duelId=${pB.duelId} opponent=${pB.opponent} entryAmount=${pB.entryAmount}`,
  );
  if (pA.duelId !== pB.duelId) throw new Error(`duelId mismatch: A=${pA.duelId} B=${pB.duelId}`);
  if (pA.correlationId) a.ack(pA.correlationId);
  if (pB.correlationId) b.ack(pB.correlationId);
  record('A+B', 'ack:sent');

  // NOTE: duel:choose is cosmetic (handlers.ts:50) — duel:choice_required is never
  // emitted by the worker. Coinflip outcome is decided by the VRF seed on-chain.
  // After match:found the worker auto-fulfills (VRF_AUTO_FULFILL_QA) → duel:resolved.
  const [resolvedA, resolvedB] = await Promise.all([
    a.waitFor('duel:resolved', 120_000),
    b.waitFor('duel:resolved', 120_000),
  ]);
  const rA = resolvedA.payload as { duelId?: string; seed?: string; winner?: string };
  const rB = resolvedB.payload as { duelId?: string; seed?: string; winner?: string };
  record('A', 'duel:resolved', `duelId=${rA.duelId} seed=${rA.seed} winner=${rA.winner}`);
  record('B', 'duel:resolved', `duelId=${rB.duelId} seed=${rB.seed} winner=${rB.winner}`);

  console.log('\n=== E2E RESULT: SUCCESS ===');
  console.log(`duelId=${rA.duelId} winner=${rA.winner} seed=${rA.seed}`);
  console.log(`total=${Date.now() - t0}ms`);
}

run().catch((err: unknown) => {
  console.error('\n=== E2E RESULT: FAILED ===');
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
