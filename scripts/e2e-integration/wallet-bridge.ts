/**
 * Wallet bridge sidecar for F2-P0 integration tests.
 *
 * HTTP server (Node `http` builtin, no Express/Fastify) that exposes a
 * JSON-RPC endpoint compatible with EIP-1193 `window.ethereum`. The browser
 * `injectWallet` mock reaches here for every `request({ method, params })`.
 *
 * Methods supported:
 *   eth_chainId, eth_accounts, eth_blockNumber, eth_getBalance,
 *   eth_call, eth_estimateGas, eth_getTransactionReceipt,
 *   eth_getTransactionByHash, eth_sendTransaction, personal_sign,
 *   wallet_switchEthereumChain, wallet_addEthereumChain (no-op acknowledged)
 *
 * Usage (hardhat local, unchanged):
 *   tsx scripts/e2e-integration/wallet-bridge.ts --port 8901 --pk 0xac09...
 *
 * Usage (Saigon variant, Phase B):
 *   tsx scripts/e2e-integration/wallet-bridge.ts \
 *     --port 8911 \
 *     --pk-env PRIVATE_KEY_PLAYER_A \
 *     --rpc-url https://saigon-testnet.roninchain.com/rpc \
 *     --chain-id 202601
 *
 * @security The private key MUST NOT appear in argv when running on Saigon —
 *   `--pk-env <VAR>` reads it from the environment. `ps`/`/proc/<pid>/cmdline`
 *   would leak `--pk 0x...` to other processes on a multi-tenant host. Logs
 *   never include the private key, only the derived public address.
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import {
  type Address,
  createPublicClient,
  createWalletClient,
  type Hex,
  http,
  type TransactionRequest,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { installLogTee } from './lib/log-tee';
import { validateAuthToken } from './lib/validate-auth-token';

// Stdout tee for Windows stdio-pipe visibility (see lib/log-tee.ts for the
// `shell: true + detached: true + stdio: pipe` rationale). Mirrors vrf-bot:
// the tee is installed BEFORE any other work and the rest of the script runs
// inside an async `main()` so console.log calls land after the event loop is
// fully entered. A prior attempt that left everything at top-level (parseArgs
// + createServer + server.listen sync) reproduced a process hang where the
// server.listen callback never fired even though `probeBridge` saw the port
// open — wrapping the work in `main()` fixed it (engram #1725).
installLogTee('WALLET_BRIDGE_LOG_FILE');

interface BridgeConfig {
  readonly port: number;
  readonly pk: Hex;
  readonly rpcUrl: string;
  readonly chainId: number;
  /** Shared-secret Bearer token for request authentication (optional — empty string disables auth) */
  readonly authToken: string;
}

function parseArgs(): BridgeConfig {
  const args = process.argv.slice(2);
  let port = 8901;
  let pk: Hex | null = null;
  let pkEnv: string | null = null;
  let rpcUrl = process.env.NEXT_PUBLIC_RPC_URL ?? 'http://127.0.0.1:8545';
  let chainId = 31337;
  // Auth token: --auth-token <hex> or BRIDGE_AUTH_TOKEN env var. Empty = no auth.
  let authToken = process.env.BRIDGE_AUTH_TOKEN ?? '';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port') port = Number(args[++i]);
    else if (args[i] === '--pk') pk = args[++i] as Hex;
    else if (args[i] === '--pk-env') pkEnv = args[++i] as string;
    else if (args[i] === '--rpc-url') rpcUrl = args[++i] as string;
    else if (args[i] === '--chain-id') chainId = Number(args[++i]);
    else if (args[i] === '--auth-token') authToken = args[++i] as string;
  }

  // Resolve pk: --pk takes precedence (backward compat with hardhat globalSetup),
  // --pk-env reads from environment (used by Saigon globalSetup to avoid leaking
  // the key via argv). One of the two MUST be provided.
  if (!pk && pkEnv) {
    const fromEnv = process.env[pkEnv];
    if (!fromEnv) {
      console.error(`[wallet-bridge] --pk-env ${pkEnv} but env var is unset`);
      process.exit(1);
    }
    pk = fromEnv as Hex;
  }
  if (!pk) {
    console.error('[wallet-bridge] missing --pk or --pk-env <VAR>');
    process.exit(1);
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(pk)) {
    console.error('[wallet-bridge] resolved pk is not a valid 0x-prefixed 32-byte hex');
    process.exit(1);
  }

  return { port, pk, rpcUrl, chainId, authToken };
}

type JsonRpcRequest = { jsonrpc: '2.0'; id: number | string; method: string; params?: unknown[] };
type JsonRpcResponse =
  | { jsonrpc: '2.0'; id: number | string; result: unknown }
  | { jsonrpc: '2.0'; id: number | string; error: { code: number; message: string } };

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function main(): Promise<void> {
  const { port, pk, rpcUrl, chainId, authToken } = parseArgs();
  const account = privateKeyToAccount(pk);

  const chain = {
    id: chainId,
    // Native currency label is informational here — the bridge never displays it
    // and the browser provider derives its own from chainId via wagmi. RON for
    // chainId 2020/202601, ETH for 31337 (hardhat default), inferred best-effort.
    name:
      chainId === 202601 ? 'Ronin Saigon Testnet' : chainId === 2020 ? 'Ronin' : 'Hardhat Local',
    nativeCurrency: {
      name: chainId === 31337 ? 'ETH' : 'RON',
      symbol: chainId === 31337 ? 'ETH' : 'RON',
      decimals: 18,
    },
    rpcUrls: { default: { http: [rpcUrl] } },
  } as const;

  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain, transport: http(rpcUrl) });

  // Tracks whether the user has "approved" wallet access via eth_requestAccounts.
  // Real wallets gate `eth_accounts` behind user consent: it returns `[]` until
  // the user clicks "Connect" (which triggers `eth_requestAccounts`). Returning
  // the address unconditionally caused wagmi to auto-detect a connected state
  // on mount, which then reconciled to disconnected (debugged 2026-05-07).
  let hasUserApproved = false;
  // Monotonic nonce floor per bridge signer (see eth_sendTransaction retry).
  let lastSignedNonce = -1;

  async function dispatch(method: string, params: unknown[]): Promise<unknown> {
    switch (method) {
      case 'eth_chainId':
        return `0x${chainId.toString(16)}`;
      case 'eth_accounts':
        return hasUserApproved ? [account.address.toLowerCase()] : [];
      case 'eth_requestAccounts':
        hasUserApproved = true;
        return [account.address.toLowerCase()];
      case 'eth_blockNumber': {
        const bn = await publicClient.getBlockNumber();
        return `0x${bn.toString(16)}`;
      }
      case 'eth_getBalance': {
        const [address] = params as [Address, string?];
        const bal = await publicClient.getBalance({ address });
        return `0x${bal.toString(16)}`;
      }
      case 'eth_call': {
        const [tx] = params as [
          { to: Address; data: Hex; from?: Address; value?: Hex; gas?: Hex },
          string?,
        ];
        const result = await publicClient.call({
          to: tx.to,
          data: tx.data,
          account: tx.from ?? account.address,
          value: tx.value ? BigInt(tx.value) : undefined,
          gas: tx.gas ? BigInt(tx.gas) : undefined,
        });
        return result.data ?? '0x';
      }
      case 'eth_estimateGas': {
        const [tx] = params as [{ to: Address; data?: Hex; from?: Address; value?: Hex }];
        const gas = await publicClient.estimateGas({
          account: tx.from ?? account.address,
          to: tx.to,
          data: tx.data,
          value: tx.value ? BigInt(tx.value) : undefined,
        });
        return `0x${gas.toString(16)}`;
      }
      case 'eth_getTransactionReceipt': {
        const [hash] = params as [Hex];
        const receipt = await publicClient.getTransactionReceipt({ hash }).catch(() => null);
        return receipt;
      }
      case 'eth_getTransactionByHash': {
        const [hash] = params as [Hex];
        const tx = await publicClient.getTransaction({ hash }).catch(() => null);
        return tx;
      }
      case 'eth_sendTransaction': {
        const [tx] = params as [TransactionRequest & { from?: Address }];
        // Defense-in-depth: if the page-side script sends with a `from` that
        // doesn't match our signer, that is a wagmi/viem misconfiguration in
        // the test (wrong player picked). Hard-throw so the failure surfaces
        // immediately here, not in a downstream wrong-balance assertion.
        if (tx.from && tx.from.toLowerCase() !== account.address.toLowerCase()) {
          throw new Error(
            `eth_sendTransaction tx.from=${tx.from} does not match bridge signer ${account.address}. The caller likely picked the wrong player.`,
          );
        }
        // Deposit→search cascades three TXs in seconds against the load-
        // balanced public RPC: nodes disagree on the account's pending nonce
        // (repro .tmp/retry-probe.mjs: two consecutive 'pending' reads serve
        // the SAME nonce while the first TX is still propagating), so the
        // broadcast rejects with 'lower than the current nonce'. A repeat of
        // the remote read can serve the same stale value forever — the fix is
        // a monotonic local counter: read once, then never sign below the
        // highest nonce this bridge has already used (the operator nonce-queue
        // pattern, applied to the fixture). Anything that is NOT a stale-nonce
        // rejection (invalid params, reverts) fails fast — classifying it as
        // stale would burn nonce slots on a shared signer.
        const baseNonce = await publicClient.getTransactionCount({
          address: account.address,
          blockTag: 'pending',
        });
        let nonce = Math.max(baseNonce, lastSignedNonce + 1);
        let lastErr: unknown;
        for (let attempt = 0; attempt < 5; attempt++) {
          if (attempt > 0) {
            await new Promise((r) => setTimeout(r, 1_000));
            nonce += 1; // skip the contested slot — it may still land later
          }
          try {
            // biome-ignore lint/suspicious/noConsole: bridge is a CLI sidecar
            console.log(`[wallet-bridge:tx] attempt=${attempt} nonce=${nonce} to=${tx.to} gas=${tx.gas}`);
            const hash = await walletClient.sendTransaction({
              account,
              to: tx.to ?? null,
              data: (tx as { data?: Hex }).data,
              value: tx.value ? BigInt(tx.value) : undefined,
              gas: tx.gas ? BigInt(tx.gas) : undefined,
              nonce,
            });
            lastSignedNonce = nonce;
            return hash;
          } catch (err) {
            lastErr = err;
            const msg = err instanceof Error ? err.message : String(err);
            const staleNonce =
              msg.includes('lower than the current nonce') ||
              msg.includes('nonce too low');
            if (!staleNonce) throw err;
          }
        }
        throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
      }
      case 'personal_sign': {
        // EIP-1474 canonical order: [message, address]. The browser-side viem
        // hex-encodes the plaintext before sending RPC (see viem/_esm/actions/
        // wallet/signMessage.js:60 — `params: [stringToHex(message), addr]`).
        // The bridge therefore receives `params[0]` as a HEX STRING, not the
        // SIWE plaintext.
        const [rawMessage, claimedAddress] = params as [unknown, unknown];
        if (typeof rawMessage !== 'string') {
          throw new Error('personal_sign: expected string at params[0]');
        }
        // Hex shape guard — `rawMessage as Hex` below is compile-time only.
        // viem's `{ raw }` overload expects hex bytes; non-hex strings would
        // propagate to `hexToBytes` inside `size()` and produce a confusing
        // viem stack trace instead of a clear bridge error. Adversarial R3.
        if (!/^0x[0-9a-fA-F]*$/.test(rawMessage)) {
          throw new Error(
            `personal_sign: params[0] is not a valid hex string (got length=${rawMessage.length})`,
          );
        }
        // Fail-closed: require an explicit signer address that matches the bridge's account.
        // Cross-model R1 HIGH: prior `typeof ... === 'string' && ...` skipped validation when
        // the caller omitted params[1], leaking signatures to non-signer-bound requests.
        if (
          typeof claimedAddress !== 'string' ||
          claimedAddress.toLowerCase() !== account.address.toLowerCase()
        ) {
          throw new Error(
            `personal_sign: address mismatch — claimed=${String(claimedAddress)} signer=${account.address}`,
          );
        }
        // CRITICAL: pass `{ raw }` instead of `{ message: rawMessage as string }`.
        // viem's toPrefixedMessage.js treats `typeof message === 'string'` as
        // plaintext and calls `stringToHex(message)` again — DOUBLE-ENCODING the
        // hex string. The resulting signature is over `EIP191(hex_chars_of(hex_chars_of(plaintext)))`,
        // not over `EIP191(plaintext_bytes)`. siwe.verify() on the worker then
        // recovers the wrong address → sigValid=false → auth:failed → reconnect
        // loop (engram #1717 — root cause of the 11-layer spec-03 cascade).
        // The `{ raw }` overload (toPrefixedMessage.js:9-10) uses the hex bytes
        // verbatim, producing the correct EIP-191 signature.
        return await account.signMessage({ message: { raw: rawMessage as Hex } });
      }
      case 'wallet_switchEthereumChain':
      case 'wallet_addEthereumChain':
        return null;
      case 'wallet_revokePermissions': {
        // Wagmi v2 injected connector calls this during disconnect AND during
        // certain reconnect-cleanup paths when the persisted connection's
        // connector id doesn't match the current config (debugged engram #1615
        // — wagmi disconnects mid-flow if revokePermissions throws "Unsupported
        // method"). Real wallets respond with null; we mirror that. The mock
        // also resets `hasUserApproved` so a subsequent reconnect goes through
        // the full `eth_requestAccounts` flow rather than auto-resuming.
        hasUserApproved = false;
        return null;
      }
      default:
        throw new Error(`Unsupported method: ${method}`);
    }
  }

  async function handleRpc(req: JsonRpcRequest): Promise<JsonRpcResponse> {
    try {
      const result = await dispatch(req.method, req.params ?? []);
      return { jsonrpc: '2.0', id: req.id, result };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // e2e diagnostics (07-bot-offer): the UI maps unexplained bridge errors
      // to the generic 'La transacción falló' — this names the real cause.
      if (req.method === 'eth_sendTransaction' || req.method === 'eth_estimateGas') {
        // biome-ignore lint/suspicious/noConsole: bridge is a CLI sidecar
        console.log(`[wallet-bridge:err] ${req.method} → ${message.slice(0, 800)}`);
      }
      return { jsonrpc: '2.0', id: req.id, error: { code: -32000, message } };
    }
  }

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (req.method === 'OPTIONS') {
      // Preflight: skip auth — OPTIONS carries no Authorization by spec
      res.writeHead(204, {
        'access-control-allow-origin': 'http://localhost:3000',
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'content-type, authorization',
      });
      res.end();
      return;
    }

    // Authenticate all non-preflight requests when a shared secret is configured
    if (authToken) {
      const headers = req.headers as Record<string, string | string[] | undefined>;
      if (!validateAuthToken(headers, authToken)) {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32001, message: 'Unauthorized' },
          }),
        );
        return;
      }
    }

    if (req.method !== 'POST' || !req.url?.startsWith('/rpc')) {
      res.writeHead(404).end();
      return;
    }
    void readBody(req).then(async (body) => {
      let parsed: JsonRpcRequest;
      try {
        parsed = JSON.parse(body) as JsonRpcRequest;
      } catch {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'invalid json' }));
        return;
      }
      const response = await handleRpc(parsed);
      res.writeHead(200, {
        'content-type': 'application/json',
        'access-control-allow-origin': 'http://localhost:3000',
      });
      res.end(JSON.stringify(response));
    });
  });

  // Listen on all interfaces so both IPv4 (127.0.0.1) and IPv6 (::1) work.
  // The browser may resolve `localhost` to ::1 on Windows; binding only to
  // 127.0.0.1 caused ECONNREFUSED in the test browser.
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.removeListener('error', reject);
      // biome-ignore lint/suspicious/noConsole: bridge is a CLI sidecar
      console.log(`[wallet-bridge] account=${account.address} port=${port} chainId=${chainId}`);
      // biome-ignore lint/suspicious/noConsole: bridge is a CLI sidecar
      console.log(`[wallet-bridge] auth=${authToken ? 'enabled' : 'DISABLED — fail-open'}`);
      resolve();
    });
  });

  const shutdown = (): void => {
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('[wallet-bridge] fatal:', err);
  process.exit(1);
});
