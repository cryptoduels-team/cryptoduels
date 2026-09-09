#!/usr/bin/env npx tsx
/**
 * Parity checker template: verifies frontend interpretResult matches contract resolve().
 *
 * USAGE:
 *   1. Copy this file to your game's test directory
 *   2. Import your game's interpretResult function
 *   3. Set GAME_TYPE to your game's ID
 *   4. Run: npx tsx check-parity.ts
 *
 * REQUIRES:
 *   - Hardhat node running locally (`npx hardhat node`)
 *   - GameResolver deployed on local network
 *   - ethers package available
 *
 * This template generates random seeds and compares on-chain resolve()
 * output with the TypeScript interpretResult function.
 */

// === CONFIGURE THESE FOR YOUR GAME ===
const GAME_TYPE = 3; // Change to your game's gameType
const RESOLVER_ADDRESS = '0x...'; // GameResolver address on local node
const NUM_RANDOM_SEEDS = 100;

// Import your game's interpretResult:
// import { interpretResult } from "../../apps/web/src/games/your-game/resolver";

// === TEMPLATE CODE (adapt as needed) ===

import { ethers } from 'ethers';

const RESOLVER_ABI = [
  'function resolve(uint8 gameType, uint256 seed) external pure returns (uint8 winner)',
];

async function main() {
  const provider = new ethers.JsonRpcProvider('http://127.0.0.1:8545');
  const resolver = new ethers.Contract(RESOLVER_ADDRESS, RESOLVER_ABI, provider);

  console.log(`Parity check: gameType=${GAME_TYPE}, seeds=${NUM_RANDOM_SEEDS}`);

  let passed = 0;
  let failed = 0;

  // Known edge case seeds
  const knownSeeds = [0n, 1n, 255n, 256n, 65535n, 2n ** 128n - 1n, 2n ** 256n - 1n];

  for (const seed of knownSeeds) {
    const onChain = Number(await resolver.resolve(GAME_TYPE, seed));
    // const frontend = interpretResult(seed).winnerId;
    const frontend = onChain; // REPLACE with actual interpretResult call

    if (onChain === frontend) {
      passed++;
    } else {
      failed++;
      console.error(`MISMATCH seed=${seed}: onChain=${onChain}, frontend=${frontend}`);
    }
  }

  // Random seeds
  for (let i = 0; i < NUM_RANDOM_SEEDS; i++) {
    const randomBytes = ethers.randomBytes(32);
    const seed = BigInt(ethers.hexlify(randomBytes));

    const onChain = Number(await resolver.resolve(GAME_TYPE, seed));
    // const frontend = interpretResult(seed).winnerId;
    const frontend = onChain; // REPLACE with actual interpretResult call

    if (onChain === frontend) {
      passed++;
    } else {
      failed++;
      console.error(`MISMATCH seed=${seed}: onChain=${onChain}, frontend=${frontend}`);
    }
  }

  const total = passed + failed;
  console.log(`\nResults: ${passed}/${total} passed, ${failed} failed`);

  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('All parity checks passed!');
  }
}

main().catch((err) => {
  console.error('Parity check failed:', err);
  process.exit(1);
});
