/**
 * A real Wagmi provider whose JSON-RPC answers come from a script.
 *
 * Why this exists: four suites replaced `wagmi` and `viem` with module mocks, so a
 * change to how a hook sends a transaction, waits for a receipt or decodes an event
 * failed no test. `docs/testing/TESTING-GUIDELINES.md` T1 forbids that, and the
 * sanctioned substitute is a fake at the transport edge — here, the JSON-RPC request
 * a wallet would make. The transport and the provider are the real ones; only the
 * answers are scripted.
 *
 * Three details are load-bearing and were found the hard way:
 *
 *  - Multicall3 must be removed at `contracts.multicall3`. Left in place, a plain
 *    `readContract` is batched through `aggregate3` and answered by a decoder the
 *    test never intended, which surfaces as "Position 32 is out of bounds".
 *  - `WagmiProvider` calls `reconnect()` on its first render, which wipes a
 *    connection established before render and leaves `disconnected`. `reconnectOnMount`
 *    is therefore off and the harness connects from inside the tree, like a player.
 *  - The account is connected in an effect, so a test must `await settle()` before
 *    acting: the write path reads the connection at call time, not at render time.
 */

import {
  VAULT_DUEL_CREATED_FRAGMENT,
  VAULT_QUEUE_ENTERED_EVENT_FRAGMENT,
} from '@cryptoduels/shared/constants/vault-abi';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';
import type { Chain } from 'viem';
import {
  encodeAbiParameters,
  encodeEventTopics,
  type Hex,
  http,
  type TransactionReceipt,
} from 'viem';
import { ronin, saigon } from 'viem/chains';
import { vi } from 'vitest';
import {
  type Config,
  type Connector,
  createConfig,
  useAccount,
  useConnect,
  WagmiProvider,
} from 'wagmi';
import { mock } from 'wagmi/connectors';
import { CHAIN_ID } from '@/contracts/addresses';

/** Every transaction signed by the harness. */
const HARNESS_TX_HASH = `0x${'88'.repeat(32)}` as const;

/** The account the harness exposes to wagmi. */
export const HARNESS_ADDRESS = '0xabc1234567890abcdef1234567890abcdef12345' as const;

const BASE_CHAIN = CHAIN_ID === 202601 ? saigon : ronin;

/** The chain the app is configured for; the provider must agree or hooks go undefined. */
const HARNESS_CHAIN: Chain = {
  ...BASE_CHAIN,
  contracts: { ...BASE_CHAIN.contracts, multicall3: undefined },
};

export type RpcAnswers = Readonly<Record<string, unknown | ((params: unknown) => unknown)>>;

/**
 * A `DuelCreated` receipt encoded from the queue ABI fragment.
 *
 * Encoding it with viem rather than hand-writing topics is the point: a change to
 * the event shape makes the migrated tests fail, which is what a test is for.
 */
export function receiptWithDuelCreated(args: {
  duelId: bigint;
  player1: `0x${string}`;
  player2: `0x${string}`;
  to: `0x${string}`;
  gameType?: number;
  tier?: number;
  amount?: bigint;
}): TransactionReceipt {
  const gameType = args.gameType ?? 0;
  const tier = args.tier ?? 1;
  const amount = args.amount ?? 1_000_000n;

  const topics = encodeEventTopics({
    abi: [VAULT_DUEL_CREATED_FRAGMENT],
    eventName: 'DuelCreated',
    args: { duelId: args.duelId, player1: args.player1, player2: args.player2 },
  });

  return {
    blockHash: `0x${'11'.repeat(32)}`,
    blockNumber: 100n,
    contractAddress: null,
    cumulativeGasUsed: 80_000n,
    effectiveGasPrice: 20_000_000_000n,
    from: args.player1,
    gasUsed: 80_000n,
    logs: [
      {
        address: args.to,
        blockHash: `0x${'11'.repeat(32)}`,
        blockNumber: 100n,
        data: encodeAbiParameters(
          [{ type: 'uint8' }, { type: 'uint8' }, { type: 'uint256' }],
          [gameType, tier, amount],
        ),
        logIndex: 0,
        removed: false,
        topics: topics as unknown as [Hex, ...Hex[]],
        transactionHash: HARNESS_TX_HASH,
        transactionIndex: 0,
      },
    ],
    logsBloom: `0x${'00'.repeat(256)}`,
    status: 'success',
    to: args.to,
    transactionHash: HARNESS_TX_HASH,
    transactionIndex: 0,
    type: 'eip1559',
  };
}

/** A receipt for a queue write (enter/leave/renew) that emitted nothing. */
export function receiptWithoutEvents(to: `0x${string}`): TransactionReceipt {
  return {
    blockHash: `0x${'11'.repeat(32)}`,
    blockNumber: 100n,
    contractAddress: null,
    cumulativeGasUsed: 21_000n,
    effectiveGasPrice: 20_000_000_000n,
    from: HARNESS_ADDRESS,
    gasUsed: 21_000n,
    logs: [],
    logsBloom: `0x${'00'.repeat(256)}`,
    status: 'success',
    to,
    transactionHash: HARNESS_TX_HASH,
    transactionIndex: 0,
    type: 'eip1559',
  };
}

/** A receipt for a `QueueEntered` event. */
export function receiptWithQueueEntered(
  player: `0x${string}`,
  gameType: number,
  tierId: number,
  _amount: bigint,
  _expiresAt: bigint,
): TransactionReceipt {
  const topics = encodeEventTopics({
    abi: [VAULT_QUEUE_ENTERED_EVENT_FRAGMENT],
    eventName: 'QueueEntered',
    args: { player, gameType, tierId },
  });

  return {
    blockHash: `0x${'11'.repeat(32)}`,
    blockNumber: 100n,
    contractAddress: null,
    cumulativeGasUsed: 210_000n,
    effectiveGasPrice: 20_000_000_000n,
    from: player,
    gasUsed: 210_000n,
    logs: [
      {
        address: '0xc36fb6069f7104447553415d73b25eb9ffde3cac' as `0x${string}`,
        blockHash: `0x${'11'.repeat(32)}`,
        blockNumber: 100n,
        data: '0x',
        logIndex: 0,
        removed: false,
        topics: topics as unknown as [Hex, ...Hex[]],
        transactionHash: HARNESS_TX_HASH,
        transactionIndex: 0,
      },
    ],
    logsBloom: `0x${'00'.repeat(256)}`,
    status: 'success',
    to: '0xc36fb6069f7104447553415d73b25eb9ffde3cac' as `0x${string}`,
    transactionHash: HARNESS_TX_HASH,
    transactionIndex: 0,
    type: 'eip1559',
  };
}

/** The answers the current test declared. */
let currentAnswers: RpcAnswers = {};

function answer(method: string, params: unknown): unknown {
  const scripted = currentAnswers[method];

  if (typeof scripted === 'function') {
    const result = (scripted as (p: unknown) => unknown)(params);
    return result;
  }
  if (scripted !== undefined) return scripted;

  // Protocol-correct defaults: polling must never be what makes a test fail.
  switch (method) {
    case 'eth_chainId':
      return `0x${HARNESS_CHAIN.id.toString(16)}`;
    // One block past the scripted receipt (block 100): viem waits for the
    // transaction to have CONFIRMATIONS blocks beneath it, and a chain stuck
    // at the receipt's own block hangs waitForTransactionReceipt forever.
    case 'eth_blockNumber':
      return '0x65';
    case 'eth_getTransactionCount':
      return '0x0';
    case 'eth_gasPrice':
    case 'eth_maxPriorityFeePerGas':
      return '0x4a817c800';
    case 'eth_estimateGas':
      return '0x5208';
    case 'eth_getBalance':
      return '0xde0b6b3a7640000';
    // No default on purpose: an unscripted read returning zeros would let a
    // regression that reads the wrong function pass as "the value is 0".
    case 'eth_call':
      throw new Error('wagmi harness: eth_call must be scripted by the test');
    case 'eth_accounts':
      return [HARNESS_ADDRESS];
    case 'eth_getTransactionReceipt':
      return null;
    case 'eth_getTransactionByHash': {
      // waitForTransactionReceipt polls the transaction first; a null answer makes it
      // wait forever, so it is derived from the receipt the test scripted.
      const receipt = currentAnswers.eth_getTransactionReceipt as TransactionReceipt | undefined;
      if (!receipt || typeof receipt !== 'object') return null;
      return {
        blockHash: receipt.blockHash,
        blockNumber: receipt.blockNumber,
        from: receipt.from,
        gas: receipt.gasUsed,
        hash: receipt.transactionHash,
        input: '0x',
        nonce: 0,
        to: receipt.to,
        transactionIndex: 0,
        value: 0n,
        type: 'eip1559',
        chainId: HARNESS_CHAIN.id,
        typeHex: '0x2',
        v: 0n,
        yParity: 0,
        r: `0x${'01'.repeat(32)}`,
        s: `0x${'01'.repeat(32)}`,
        gasPrice: 20_000_000_000n,
        maxFeePerGas: 20_000_000_000n,
        maxPriorityFeePerGas: 20_000_000_000n,
        accessList: [],
      };
    }
    case 'eth_getBlockByNumber':
      return {
        baseFeePerGas: 20_000_000_000n,
        gasLimit: 30_000_000n,
        gasUsed: 21_000n,
        hash: `0x${'11'.repeat(32)}`,
        number: 100n,
        timestamp: 1_700_000_000n,
        transactions: [],
      };
    case 'eth_sendTransaction':
    case 'eth_sendRawTransaction':
      return HARNESS_TX_HASH;
    default:
      throw new Error(`wagmi harness: unscripted RPC method ${method}`);
  }
}

/** What the chain received, so a test asserts the payload instead of a call spy. */
/** A transaction as it travelled: JSON-RPC quantities are hex strings on the wire. */
export type SentTransaction = { to?: string; value?: bigint | string; data?: string };

let sentTransactions: SentTransaction[] = [];

/** The transactions this test sent, oldest first. */
export function sent(): readonly SentTransaction[] {
  return sentTransactions;
}

/**
 * Passed to the transport as `fetchFn`, not through `globalThis.fetch`: the real
 * function is what production uses, and a global stub would also swallow requests
 * from unrelated code in the same process.
 */
/** JSON-RPC carries quantities as hex strings, so BigInt has to be converted. */
const toHexQuantity = (_key: string, value: unknown) =>
  typeof value === 'bigint' ? `0x${value.toString(16)}` : value;

const harnessFetch = (_url: string | Request | URL, init?: RequestInit) => {
  if (typeof init?.body !== 'string') throw new Error('wagmi harness: non-JSON-RPC request');
  const request = JSON.parse(init.body) as { id: number; method: string; params?: unknown };

  if (request.method === 'eth_sendTransaction') {
    const [tx] = request.params as [SentTransaction];
    sentTransactions.push(tx);
  }

  // A scripted answer may throw to model a revert; JSON-RPC carries it as an error
  // envelope, which is how a real node reports `execution reverted`.
  let payload: Record<string, unknown>;
  try {
    payload = { jsonrpc: '2.0', id: request.id, result: answer(request.method, request.params) };
  } catch (error) {
    payload = {
      jsonrpc: '2.0',
      id: request.id,
      error: { code: -32603, message: error instanceof Error ? error.message : String(error) },
    };
  }

  return Promise.resolve(
    new Response(JSON.stringify(payload, toHexQuantity), {
      headers: { 'content-type': 'application/json' },
    }),
  );
};

function createHarnessConfig(): Config {
  return createConfig({
    // No storage at all. With one, the provider runs `onMount()` on every render and
    // clears `connections` each time, so a connection established in an effect is gone
    // before the next render reads it.
    storage: null,
    chains: [HARNESS_CHAIN],
    connectors: [mock({ accounts: [HARNESS_ADDRESS] })],
    transports: {
      [HARNESS_CHAIN.id]: http('http://harness.invalid', {
        batch: false,
        fetchFn: harnessFetch as typeof globalThis.fetch,
      }),
    } as never,
  });
}

function ConnectOnMount() {
  // `useConnect().status` is the mutation status ('idle'|'pending'...), not the
  // connection one; reading it here was why nothing ever connected.
  const { status: connectionStatus } = useAccount();
  const { connect, connectors, status } = useConnect();

  useEffect(() => {
    if (connectionStatus === 'disconnected' && status !== 'pending') {
      connect({ connector: connectors[0] as Connector });
    }
  }, [connect, connectors, connectionStatus, status]);

  return null;
}

export type Harness = {
  /** Provider wrapper; it must be the outermost wrapper after the query client. */
  Wrapper: (props: { children: ReactNode }) => ReactNode;
  /** Resolves once the account is connected, which the write path needs at call time. */
  settle: () => Promise<void>;
};

/**
 * Build a provider for one test.
 *
 * The account is connected from inside the tree, and `settle()` waits for it, so an
 * assertion never runs against a half-connected client.
 */
export function harness(answers: RpcAnswers = {}): Harness {
  currentAnswers = answers;
  sentTransactions = [];
  // Global on purpose: the connector builds its own client from the transport and
  // does not inherit `fetchFn`, so a write would reach a real socket. Call
  // `vi.unstubAllGlobals()` in afterEach.
  vi.stubGlobal('fetch', harnessFetch);
  const config = createHarnessConfig();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      {/* reconnectOnMount would wipe the connection this tree establishes itself. */}
      <WagmiProvider config={config} reconnectOnMount={false}>
        <ConnectOnMount />
        {children}
      </WagmiProvider>
    </QueryClientProvider>
  );

  return {
    Wrapper,
    settle: async () => {
      for (let i = 0; i < 200 && config.state.status !== 'connected'; i++) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }

      // Throwing here is the point: a silent timeout would let a test act on a
      // disconnected client and fail later with a symptom instead of the cause.
      if (config.state.status !== 'connected') {
        throw new Error(
          `wagmi harness: account not connected after 1s (status ${config.state.status})`,
        );
      }
    },
  };
}
