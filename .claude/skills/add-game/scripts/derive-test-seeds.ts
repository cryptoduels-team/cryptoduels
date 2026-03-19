#!/usr/bin/env npx tsx
/**
 * Derive test seeds for any game's bit-range pattern.
 * Usage: npx tsx derive-test-seeds.ts --p1 <raw> --p2 <raw> [--tie <0|1>]
 * Example: npx tsx derive-test-seeds.ts --p1 5 --p2 2
 * Output: seed as decimal and hex
 *
 * Bit layout (matches GameResolver.sol):
 *   bits 0-7:   Player 1 raw value
 *   bits 8-15:  Player 2 raw value
 *   bits 16+:   Tiebreaker (0 = P1 wins tie, 1 = P2 wins tie)
 */

function deriveTestSeed(p1Raw: number, p2Raw: number, tiebreaker: 0 | 1 = 0): bigint {
  return BigInt(p1Raw) | (BigInt(p2Raw) << 8n) | (BigInt(tiebreaker) << 16n);
}

function parseArgs(argv: string[]): { p1: number; p2: number; tie: 0 | 1 } {
  const p1Idx = argv.indexOf("--p1");
  const p2Idx = argv.indexOf("--p2");
  const tieIdx = argv.indexOf("--tie");

  if (p1Idx === -1 || p2Idx === -1) {
    console.error("Usage: npx tsx derive-test-seeds.ts --p1 <raw> --p2 <raw> [--tie <0|1>]");
    console.error("Example: npx tsx derive-test-seeds.ts --p1 5 --p2 2");
    console.error("Example (tie): npx tsx derive-test-seeds.ts --p1 3 --p2 3 --tie 1");
    process.exit(1);
  }

  const p1 = Number(argv[p1Idx + 1]);
  const p2 = Number(argv[p2Idx + 1]);
  const tie = tieIdx !== -1 ? (Number(argv[tieIdx + 1]) as 0 | 1) : 0;

  if (isNaN(p1) || isNaN(p2) || (tie !== 0 && tie !== 1)) {
    console.error("Error: p1 and p2 must be numbers, tie must be 0 or 1");
    process.exit(1);
  }

  return { p1, p2, tie };
}

const { p1, p2, tie } = parseArgs(process.argv.slice(2));
const seed = deriveTestSeed(p1, p2, tie);

console.log(`Seed: ${seed} (0x${seed.toString(16)})`);
console.log(`  P1 raw (bits 0-7):   ${p1}`);
console.log(`  P2 raw (bits 8-15):  ${p2}`);
console.log(`  Tiebreaker (bit 16): ${tie}`);

// Also show game-specific interpretations
console.log("\nGame interpretations:");
console.log(`  CoinFlip: seed % 2 = ${Number(seed % 2n)} → ${seed % 2n === 0n ? "P1 wins" : "P2 wins"}`);
console.log(`  Dice:     P1=${(Number(seed % 6n) + 1)}, P2=${(Number((seed >> 8n) % 6n) + 1)}`);
console.log(`  H/L:      P1=${(Number(seed % 100n) + 1)}, P2=${(Number((seed >> 8n) % 100n) + 1)}`);
