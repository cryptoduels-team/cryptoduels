/**
 * Content-Security-Policy `connect-src` builder.
 *
 * Extracted from `proxy.ts` so the allowlist logic is unit-testable without the
 * NextRequest/NextResponse machinery (proxy.ts lives at the app root, outside
 * the `src/**` test glob).
 *
 * @security The relaxed dev/integration branch is kept off real deployments by
 * the hard guard in `proxy.ts` (requires ALLOW_INTEGRATION_MODE=1 and throws on
 * Vercel). This module only decides the directive value; the guard decides when
 * the relaxed value may apply.
 */

/** Ronin Saigon public RPC origin. The browser wagmi publicClient reads here. */
export const SAIGON_RPC_ORIGIN = 'https://saigon-testnet.roninchain.com';

/**
 * Build the `connect-src` allowlist extra (appended after `'self'`).
 *
 * - Production (non-integration): production WS endpoint + Ronin RPC +
 *   WalletConnect relays.
 * - Dev / integration: local WS/HTTP servers (Turbopack HMR, local worker,
 *   hardhat RPC, wallet-bridges).
 */
export function buildConnectSrcExtra(
  isProd: boolean,
  isIntegration: boolean,
  wsUrl: string,
): string {
  if (isProd && !isIntegration) {
    return [
      wsUrl,
      'https://api.roninchain.com',
      SAIGON_RPC_ORIGIN,
      'https://x.skymavis.com',
      'wss://relay.walletconnect.org',
      'wss://relay.walletconnect.com',
      'https://verify.walletconnect.org',
      'https://verify.walletconnect.com',
      'https://rpc.walletconnect.org',
    ].join(' ');
  }
  // Dev / integration: local servers (Turbopack HMR, worker, hardhat RPC,
  // wallet-bridges) PLUS the Saigon RPC origin. The browser wagmi publicClient
  // reads (balanceOf, waitForTransactionReceipt) hit this origin directly over
  // HTTPS in the Saigon E2E variant — same origin production already trusts.
  // Without it the deposit UI froze on "Confirmando aprobación…" (the reads
  // were CSP-blocked while writes via the localhost bridge succeeded).
  //
  // A remote worker is added when one is configured. The E2E harness can point the
  // UI at the deployed worker instead of a local one, and without this the socket
  // is blocked by the policy rather than by the network — a failure that looks
  // like the worker being down. Only a non-local wsUrl is appended, so the default
  // policy is unchanged, and the integration mode itself is still gated by
  // ALLOW_INTEGRATION_MODE=1 on the server.
  const remoteWorker = /^wss?:\/\/(?!localhost|127\.0\.0\.1)/.test(wsUrl) ? ` ${wsUrl}` : '';
  return `ws://localhost:* http://localhost:* wss://localhost:* ${SAIGON_RPC_ORIGIN}${remoteWorker}`;
}
