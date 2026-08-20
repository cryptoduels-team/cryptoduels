#!/usr/bin/env node
/**
 * Check Saigon VRF coordinator for recent activity — assess if oracle is healthy.
 */
import { createPublicClient, http } from 'viem';

const VRF_COORDINATOR = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';

const client = createPublicClient({
  chain: {
    id: 202601,
    name: 'Saigon',
    nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
    rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
  },
  transport: http('https://saigon-testnet.roninchain.com/rpc'),
});

const block = await client.getBlockNumber();
console.log('Current block:', block.toString());

// Get all logs from VRF coordinator in last 10000 blocks
const logs = await client.getLogs({
  address: VRF_COORDINATOR,
  fromBlock: block - 10000n,
  toBlock: 'latest',
});
console.log('VRF coordinator logs (last 10000 blocks):', logs.length);
if (logs.length > 0) {
  console.log('Latest VRF log:');
  const last = logs[logs.length - 1];
  console.log(
    '  block:',
    last.blockNumber.toString(),
    'topic0:',
    last.topics[0].slice(0, 10),
    'tx:',
    last.transactionHash,
  );
  console.log('First VRF log in range:');
  const first = logs[0];
  console.log('  block:', first.blockNumber.toString(), 'topic0:', first.topics[0].slice(0, 10));
} else {
  console.log('NO VRF coordinator activity in last 10000 blocks (~5.5 hours at 2s/block)');
}
