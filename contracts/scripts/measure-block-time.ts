/**
 * Block time measurement script — validates reaper VRF timeout config
 * against real Saigon block time.
 *
 * Fetches 10 consecutive blocks, computes average block time, then validates
 * that reaperVrfTimeoutBlocks * avg produces a 2-3 min wall-clock window.
 * Logs warnings outside sane range.
 *
 * Reaper config names from apps/worker/src/duels/duel-reaper.ts:54-62:
 *   reaperVrfTimeoutBlocks (default 20 ≈ 40s @ 2s/block)
 *   reaperEmergencyTimeoutBlocks (default 300 ≈ 10 min @ 2s/block)
 *
 * Usage:
 *   cd contracts && npx tsx scripts/measure-block-time.ts
 */

import 'dotenv/config';
import { type Chain, createPublicClient, http } from 'viem';

const saigon: Chain = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
};

const BLOCKS_TO_FETCH = 10;
const REAPER_VRF_TIMEOUT_BLOCKS = 20;
const REAPER_EMERGENCY_TIMEOUT_BLOCKS = 300;

async function main() {
  const rpcUrl = process.env.SAIGON_RPC_URL || 'https://saigon-testnet.roninchain.com/rpc';
  console.log('\n=== Block Time Measurement (Saigon) ===');
  console.log(`RPC: ${rpcUrl}\n`);

  const publicClient = createPublicClient({ chain: saigon, transport: http(rpcUrl) });

  const latestBlock = await publicClient.getBlock();
  const latestNumber = latestBlock.number;
  console.log(`Latest block: ${latestNumber}`);

  // Fetch BLOCKS_TO_FETCH consecutive blocks
  const blocks = [];
  for (let i = 0; i < BLOCKS_TO_FETCH; i++) {
    const blockNum = latestNumber - BigInt(i);
    const block = await publicClient.getBlock({ blockNumber: blockNum });
    blocks.push(block);
  }

  // Compute average block time
  const timestamps = blocks.map((b) => Number(b.timestamp)).sort((a, b) => a - b);
  const blockDiffs = timestamps.slice(1).map((t, i) => t - timestamps[i]);
  const totalTime = blockDiffs.reduce((sum, d) => sum + d, 0);
  const avgBlockTime = totalTime / blockDiffs.length;

  console.log(`Blocks sampled: ${BLOCKS_TO_FETCH}`);
  console.log(`Block range: ${latestNumber - BigInt(BLOCKS_TO_FETCH - 1)} → ${latestNumber}`);
  console.log(`Average block time: ${avgBlockTime.toFixed(2)}s`);
  console.log(`Min: ${Math.min(...blockDiffs).toFixed(2)}s`);
  console.log(`Max: ${Math.max(...blockDiffs).toFixed(2)}s`);

  // Validate reaper VRF timeout config
  const vrfTimeoutWallClock = REAPER_VRF_TIMEOUT_BLOCKS * avgBlockTime;
  const emergencyTimeoutWallClock = REAPER_EMERGENCY_TIMEOUT_BLOCKS * avgBlockTime;

  console.log(`\n=== Reaper Config Validation ===`);
  console.log(
    `reaperVrfTimeoutBlocks (${REAPER_VRF_TIMEOUT_BLOCKS}) × avg (${avgBlockTime.toFixed(2)}s) = ${vrfTimeoutWallClock.toFixed(1)}s`,
  );
  console.log(
    `reaperEmergencyTimeoutBlocks (${REAPER_EMERGENCY_TIMEOUT_BLOCKS}) × avg (${avgBlockTime.toFixed(2)}s) = ${(emergencyTimeoutWallClock / 60).toFixed(1)} min`,
  );

  let hasError = false;

  // VRF timeout: expected 2-3 min (120-180s)
  if (vrfTimeoutWallClock >= 120 && vrfTimeoutWallClock <= 180) {
    console.log(`  [OK] VRF timeout wall-clock: ${vrfTimeoutWallClock.toFixed(1)}s (within 2-3 min range)`);
  } else if (vrfTimeoutWallClock >= 60 && vrfTimeoutWallClock <= 300) {
    console.warn(
      `  [WARN] VRF timeout wall-clock: ${vrfTimeoutWallClock.toFixed(1)}s (outside 2-3 min range but acceptable)`,
    );
  } else {
    console.error(
      `  [ERROR] VRF timeout wall-clock: ${vrfTimeoutWallClock.toFixed(1)}s (far outside sane range — adjust reaperVrfTimeoutBlocks)`,
    );
    hasError = true;
  }

  // Emergency timeout: expected 10+ min (600s+)
  if (emergencyTimeoutWallClock >= 600) {
    console.log(
      `  [OK] Emergency timeout wall-clock: ${(emergencyTimeoutWallClock / 60).toFixed(1)} min (>= 10 min)`,
    );
  } else {
    console.warn(
      `  [WARN] Emergency timeout wall-clock: ${(emergencyTimeoutWallClock / 60).toFixed(1)} min (< 10 min — consider increasing reaperEmergencyTimeoutBlocks)`,
    );
  }

  if (hasError) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nBlock time measurement failed:', err);
  process.exit(1);
});
