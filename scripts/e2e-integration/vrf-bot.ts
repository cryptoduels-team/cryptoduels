/**
 * MockVRF auto-fulfill bot for F2-P0 integration tests.
 *
 * Watches `MockVRFCoordinator.RandomnessRequested(reqHash, consumer)`
 * events on the local hardhat node. On each event, waits 200ms (mimicks
 * minimal real VRF latency) and calls `fulfillRandomSeed(consumer,
 * reqHash, seed)` with `seed = keccak256(reqHash, salt)`.
 *
 * Determinism: same reqHash → same seed → same duel outcome. Different
 * duels get different reqHashes → different seeds → varied outcomes.
 *
 * Usage (from globalSetup):
 *   tsx scripts/e2e-integration/vrf-bot.ts \
 *     --vrf 0xMockVRFAddress --pk 0xOperatorPK
 */

import {
  type Address,
  createPublicClient,
  createWalletClient,
  type Hex,
  http,
  keccak256,
  parseAbi,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { installLogTee } from './lib/log-tee';
import { VRF_BOT_SALT } from './lib/vrf-constants';

// Stdout tee for Windows stdio-pipe visibility (see wallet-bridge.ts header
// for the same rationale). Env var `VRF_BOT_LOG_FILE` is wired in
// global-setup.ts per spawn — one path for this single VRF bot process.
installLogTee('VRF_BOT_LOG_FILE');

const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? 'http://127.0.0.1:8545';
const CHAIN_ID = 31337;
const FULFILL_DELAY_MS = 200;

const hardhatLocal = {
  id: CHAIN_ID,
  name: 'Hardhat Local',
  nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
} as const;

const vrfAbi = parseAbi([
  'event RandomnessRequested(bytes32 reqHash, address consumer)',
  'function fulfillRandomSeed(address consumer, bytes32 reqHash, uint256 randomSeed)',
]);

function parseArgs(): { vrf: Address; pk: Hex } {
  const args = process.argv.slice(2);
  let vrf: Address | null = null;
  let pk: Hex | null = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--vrf') vrf = args[++i] as Address;
    else if (args[i] === '--pk') pk = args[++i] as Hex;
  }
  if (!vrf || !pk) {
    console.error('[vrf-bot] missing --vrf or --pk');
    process.exit(1);
  }
  return { vrf, pk };
}

function deterministicSeed(reqHash: Hex): bigint {
  const combined = (reqHash + VRF_BOT_SALT.slice(2)) as Hex;
  return BigInt(keccak256(combined));
}

async function main(): Promise<void> {
  const { vrf, pk } = parseArgs();
  const account = privateKeyToAccount(pk);
  const publicClient = createPublicClient({ chain: hardhatLocal, transport: http(RPC_URL) });
  const walletClient = createWalletClient({
    account,
    chain: hardhatLocal,
    transport: http(RPC_URL),
  });

  // biome-ignore lint/suspicious/noConsole: bot is a CLI sidecar
  console.log(`[vrf-bot] watching ${vrf} as ${account.address}`);

  const unwatch = publicClient.watchContractEvent({
    address: vrf,
    abi: vrfAbi,
    eventName: 'RandomnessRequested',
    onLogs: async (logs) => {
      for (const log of logs) {
        const reqHash = log.args.reqHash as Hex;
        const consumer = log.args.consumer as Address;
        const seed = deterministicSeed(reqHash);
        // biome-ignore lint/suspicious/noConsole: trace event
        console.log(
          `[vrf-bot] req ${reqHash.slice(0, 10)} from ${consumer} → fulfill in ${FULFILL_DELAY_MS}ms`,
        );
        await new Promise((r) => setTimeout(r, FULFILL_DELAY_MS));
        try {
          const hash = await walletClient.writeContract({
            address: vrf,
            abi: vrfAbi,
            functionName: 'fulfillRandomSeed',
            args: [consumer, reqHash, seed],
          });
          // biome-ignore lint/suspicious/noConsole: trace tx
          console.log(`[vrf-bot] fulfilled ${reqHash.slice(0, 10)} tx=${hash.slice(0, 10)}`);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error(`[vrf-bot] fulfill FAILED for ${reqHash.slice(0, 10)}: ${message}`);
        }
      }
    },
    onError: (err) => {
      console.error(`[vrf-bot] watch error:`, err);
    },
  });

  const shutdown = (): void => {
    unwatch();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('[vrf-bot] fatal:', err);
  process.exit(1);
});
