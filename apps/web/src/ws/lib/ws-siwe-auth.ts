import { createSiweMessage } from 'viem/siwe';
import { CHAIN_ID } from '@/contracts/addresses';

interface PerformSiweAuthParams {
  nonce: string;
  address: `0x${string}`;
  signMessageAsync: (args: { message: string }) => Promise<`0x${string}`>;
  ws: WebSocket;
}

type PerformSiweAuthResult =
  | { ok: true }
  | { ok: false; error: string; isUserRejected: boolean };

/**
 * Build SIWE message, sign with wallet, and send auth:siwe to server.
 *
 * @security
 * - Wallet address ONLY from useAccount() — never from server messages
 * - Re-authenticates on every reconnect (new nonce required)
 * - Stops reconnecting on explicit auth rejection (4001, 4002)
 */
export async function performSiweAuth(
  params: PerformSiweAuthParams,
): Promise<PerformSiweAuthResult> {
  const { nonce, address, signMessageAsync, ws } = params;
  try {
    const expirationTime = new Date(Date.now() + 5 * 60 * 1000);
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
