/**
 * One-off: regenerate packages/shared duel-seeds.golden.json from the real
 * captured DuelResolved fixture. Delegates to the shared derivation module
 * (same code path as the live capture script — zero drift by construction).
 * Usage: npx tsx tests/golden/regenerate-duel-seeds.ts
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveDuelSeeds, writeDuelSeedsFixture } from './duel-seeds-derivation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main(): Promise<void> {
  const fixturePath = path.join(__dirname, 'captured-duel-events/saigon/DuelResolved.json');
  const fixture = JSON.parse(await readFile(fixturePath, 'utf8')) as {
    meta: { chainId: number };
    logs: Array<{
      data: `0x${string}`;
      topics: [`0x${string}`, ...`0x${string}`[]];
      transactionHash: string;
    }>;
  };

  const derivation = deriveDuelSeeds(fixture.logs);
  if (derivation.dropped > 0) {
    console.warn(`duel seeds: ${derivation.dropped} log(s) failed to decode and were DROPPED`);
  }
  if (derivation.nonResolvedDecodes > 0) {
    console.warn(
      `duel seeds: ${derivation.nonResolvedDecodes} log(s) decoded as non-DuelResolved events`,
    );
  }
  const file = await writeDuelSeedsFixture(derivation, {
    source: 'saigon DuelResolved events',
    chainId: fixture.meta.chainId,
  });
  console.log(
    `duel seeds regenerated: ${derivation.seeds.length} -> ${path.relative(process.cwd(), file)}`,
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
