import { createSiweMessage } from 'viem/siwe';
import { CHAIN_ID } from '@/contracts/addresses';

interface PerformSiweAuthParams {
  nonce: string;
  address: `0x${string}`;
  signMessageAsync: (args: { message: string }) => Promise<`0x${string}`>;
  ws: WebSocket;
}

type PerformSiweAuthResult = { ok: true } | { ok: false; error: string; isUserRejected: boolean };

/**
 * Build SIWE message, sign with wallet, and send auth:siwe to server.
 * Address provenance and reconnect semantics are enforced by the caller (useWebSocket).
 */
const SIWE_EXPIRATION_MS = 5 * 60 * 1000; // 5 min

export async function performSiweAuth(
  params: PerformSiweAuthParams,
): Promise<PerformSiweAuthResult> {
  const { nonce, address, signMessageAsync, ws } = params;
  try {
    const expirationTime = new Date(Date.now() + SIWE_EXPIRATION_MS);
    const messageStr = createSiweMessage({
      domain: window.location.host,
      address,
      chainId: CHAIN_ID,
      uri: window.location.origin,
      version: '1',
      statement: 'Inicia sesión en CryptoDuels',
      nonce,
      expirationTime,
    });
    const signature = await signMessageAsync({ message: messageStr });
    ws.send(
      JSON.stringify({
        type: 'auth:siwe',
        payload: { message: messageStr, signature },
      }),
    );
    return { ok: true };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    // R1-H3: Distinguish user rejection (transient) from infra failure.
    // User dismissing wallet popup should NOT count toward circuit breaker.
    const isUserRejected = err instanceof Error && /reject/i.test(err.message);
    return { ok: false, error, isUserRejected };
  }
}

// ── Session-resumption token memory ──────────────────────────────

/**
 * In-memory token store keyed by lowercase address.
 * Tokens survive WebSocket reconnects but are cleared on wallet disconnect.
 * The server is the authoritative source — tokens are single-use and
 * rotated on every successful auth (resume or SIWE).
 */
const resumeTokens = new Map<string, string>();

export function setResumeToken(address: `0x${string}`, token: string): void {
  resumeTokens.set(address.toLowerCase(), token);
}

export function clearResumeToken(address?: `0x${string}`): void {
  if (address) {
    resumeTokens.delete(address.toLowerCase());
  } else {
    resumeTokens.clear();
  }
}

/**
 * Take the current resume token for the given address.
 * Does NOT clear — the caller decides when to discard.
 */
export function takeResumeToken(address: `0x${string}`): string | undefined {
  return resumeTokens.get(address.toLowerCase());
}

// ── Unified auth entry point ─────────────────────────────────────

interface PerformAuthParams {
  nonce: string;
  address: `0x${string}`;
  signMessageAsync: (args: { message: string }) => Promise<`0x${string}`>;
  ws: WebSocket;
  lastSeq?: number;
}

/**
 * Attempt resume token auth first; fall back to full SIWE if no token.
 * Returns {ok: true} when a message was sent (resume sent optimistically
 * or SIWE completed). Returns {ok: false} only when SIWE signing fails.
 */
export async function performAuth(params: PerformAuthParams): Promise<PerformSiweAuthResult> {
  const { nonce, address, signMessageAsync, ws, lastSeq } = params;
  const token = takeResumeToken(address);
  if (token) {
    ws.send(
      JSON.stringify({
        type: 'auth:resume',
        payload: { token },
        ...(lastSeq !== undefined ? { lastSeq } : {}),
      }),
    );
    return { ok: true };
  }
  return performSiweAuth({ nonce, address, signMessageAsync, ws });
}
