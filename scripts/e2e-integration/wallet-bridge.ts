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
 *   eth_getTransactionByHash, eth_sendTransaction
 *
 * Anything else proxies through to the public client (read-only).
 *
 * Usage (from globalSetup):
 *   tsx scripts/e2e-integration/wallet-bridge.ts --port 8901 --pk 0xac09...
 *
 * @security The private key comes via CLI flag; logs MUST never include
 *   it. Bridge is bound to localhost only.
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

const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? 'http://localhost:8545';
const CHAIN_ID = 31337;

const hardhatLocal = {
  id: CHAIN_ID,
  name: 'Hardhat Local',
  nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
} as const;

type JsonRpcRequest = { jsonrpc: '2.0'; id: number | string; method: string; params?: unknown[] };
type JsonRpcResponse =
  | { jsonrpc: '2.0'; id: number | string; result: unknown }
  | { jsonrpc: '2.0'; id: number | string; error: { code: number; message: string } };

function parseArgs(): { port: number; pk: Hex } {
  const args = process.argv.slice(2);
  let port = 8901;
  let pk: Hex | null = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port') port = Number(args[++i]);
    else if (args[i] === '--pk') pk = args[++i] as Hex;
  }
  if (!pk) {
    console.error('[wallet-bridge] missing --pk');
    process.exit(1);
  }
  return { port, pk };
}

const { port, pk } = parseArgs();
const account = privateKeyToAccount(pk);
const publicClient = createPublicClient({ chain: hardhatLocal, transport: http(RPC_URL) });
const walletClient = createWalletClient({
  account,
  chain: hardhatLocal,
  transport: http(RPC_URL),
});

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function handleRpc(req: JsonRpcRequest): Promise<JsonRpcResponse> {
  try {
    const result = await dispatch(req.method, req.params ?? []);
    return { jsonrpc: '2.0', id: req.id, result };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { jsonrpc: '2.0', id: req.id, error: { code: -32000, message } };
  }
}

// Tracks whether the user has "approved" wallet access via eth_requestAccounts.
// Real wallets gate `eth_accounts` behind user consent: it returns `[]` until
// the user clicks "Connect" (which triggers `eth_requestAccounts`). Returning
// the address unconditionally caused wagmi to auto-detect a connected state
// on mount, which then reconciled to disconnected (debugged 2026-05-07).
let hasUserApproved = false;

async function dispatch(method: string, params: unknown[]): Promise<unknown> {
  switch (method) {
    case 'eth_chainId':
      return `0x${CHAIN_ID.toString(16)}`;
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
      const [tx] = params as [
        { to: Address; data?: Hex; from?: Address; value?: Hex },
      ];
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
      const hash = await walletClient.sendTransaction({
        account,
        to: tx.to ?? null,
        data: (tx as { data?: Hex }).data,
        value: tx.value ? BigInt(tx.value) : undefined,
        gas: tx.gas ? BigInt(tx.gas) : undefined,
      });
      return hash;
    }
    case 'wallet_switchEthereumChain':
    case 'wallet_addEthereumChain':
      return null;
    default:
      throw new Error(`Unsupported method: ${method}`);
  }
}

const server = createServer((req: IncomingMessage, res: ServerResponse) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
    });
    res.end();
    return;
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
      'access-control-allow-origin': '*',
    });
    res.end(JSON.stringify(response));
  });
});

// Listen on all interfaces so both IPv4 (127.0.0.1) and IPv6 (::1) work.
// The browser may resolve `localhost` to ::1 on Windows; binding only to
// 127.0.0.1 caused ECONNREFUSED in the test browser.
server.listen(port, () => {
  // biome-ignore lint/suspicious/noConsole: bridge is a CLI sidecar
  console.log(`[wallet-bridge] account=${account.address} port=${port}`);
});

const shutdown = (): void => {
  server.close(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
