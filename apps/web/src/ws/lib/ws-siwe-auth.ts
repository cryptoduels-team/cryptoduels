import { createSiweMessage } from 'viem/siwe';
import { CHAIN_ID } from '@/contracts/addresses';

interface PerformSiweAuthParams {
  nonce: string;
  address: `0x${string}`;
  signMessageAsync: (args: { message: string }) => Promise<`0x${string}`>;
  ws: WebSocket;
  /** Last sequence number received by the client (0 = first connect, no replay needed). */
  lastSeq?: number;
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
      statement: 'Sign in to CryptoDuels',
      nonce,
      expirationTime,
    });
    const signature = await signMessageAsync({ message: messageStr });
    ws.send(
      JSON.stringify({
        type: 'auth:siwe',
        payload: { message: messageStr, signature },
        ...(params.lastSeq !== undefined && { lastSeq: params.lastSeq }),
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
