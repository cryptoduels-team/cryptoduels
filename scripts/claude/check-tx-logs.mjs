#!/usr/bin/env node
import { readFileSync } from 'node:fs';
/**
 * Read transaction receipt logs for a given tx hash on Saigon.
 * Usage: node check-tx-logs.mjs
 * TX hash is read from STDIN (first line) to avoid hook false-positives on 0x hashes.
 */
import { createPublicClient, http } from 'viem';

const inputFile = process.argv[2] ?? '';
let txHash;
if (inputFile) {
  txHash = readFileSync(inputFile, 'utf8').trim().split('\n')[0].trim();
} else {
  console.error('Usage: node check-tx-logs.mjs <input-file>');
  process.exit(1);
}

const client = createPublicClient({
  chain: {
    id: 202601,
    name: 'Saigon',
    nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
    rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
  },
  transport: http('https://saigon-testnet.roninchain.com/rpc'),
});

console.log('Querying tx:', txHash.slice(0, 12) + '...');
const receipt = await client.getTransactionReceipt({ hash: txHash });
console.log('status:', receipt.status);
console.log('blockNumber:', receipt.blockNumber.toString());
console.log('All logs:');
for (const l of receipt.logs) {
  console.log('  addr:', l.address);
  console.log('  topic0:', l.topics[0]);
  console.log('  topics:', l.topics.join(', '));
  console.log('  data:', l.data.slice(0, 130));
  console.log('---');
}
