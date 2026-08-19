import { type Address, createPublicClient, http } from 'viem';

const saigon = {
  id: 202601,
  name: 'Saigon',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
} as const;
const VRF_COORDINATOR: Address = '0xa60c1e07fa030e4b49eb54950adb298ab94dd312';

const client = createPublicClient({ chain: saigon, transport: http() });
const head = await client.getBlockNumber();
const fromBlock = head - 5000n; // last ~2.7h

console.log(
  `Scanning blocks ${fromBlock} → ${head} for ALL logs from VRF coordinator ${VRF_COORDINATOR}`,
);
const logs = await client.getLogs({ address: VRF_COORDINATOR, fromBlock, toBlock: head });
console.log(`Total logs emitted by coordinator in last 5000 blocks: ${logs.length}`);
if (logs.length > 0) {
  // Group by topic[0] (event signature)
  const sigGroups = new Map<string, number>();
  for (const log of logs) {
    const sig = log.topics[0] ?? 'no-topic';
    sigGroups.set(sig, (sigGroups.get(sig) ?? 0) + 1);
  }
  console.log('\nBy event signature:');
  for (const [sig, count] of sigGroups) {
    console.log(`  ${sig}: ${count}`);
  }
  console.log('\nFirst 5 logs:');
  for (const log of logs.slice(0, 5)) {
    console.log(
      `  block ${log.blockNumber} tx ${log.transactionHash?.slice(0, 10)}... topics[0]=${log.topics[0]?.slice(0, 10)}...`,
    );
  }
  console.log(`\nLatest log block: ${logs[logs.length - 1].blockNumber}`);
  console.log(
    `Time since latest: ${(((Number(head) - Number(logs[logs.length - 1].blockNumber!)) * 2) / 60).toFixed(1)} min ago`,
  );
} else {
  console.log('\n[!!] VRF coordinator has emitted ZERO events in the last 5000 blocks (~2.7h).');
  console.log('     Sky Mavis VRF Saigon service appears INACTIVE.');
}
