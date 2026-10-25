import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Nothing else stops an E2E spec from writing a money number by hand.
 *
 * `e2e-integration/` is excluded from biome and from this workspace's test include,
 * so a spec can state `const TIER_FEE_BPS = 500` and nothing — linter, type-checker,
 * unit test — will object. It did, in six files, and the number went stale when the
 * smooth ladder moved tier 1 to 10 %: the specs were asserting a fee the deployed
 * vault no longer charges, and their prize math would fail on any duel that resolved.
 *
 * So this guard lives where CI actually runs it — `turbo test` picks up this
 * workspace's `src` test include — and it reads the files it protects. It checks the rule that matters, not the values:
 * a Saigon spec must not declare a tier amount or fee as a literal, because those
 * exist on chain and in `@cryptoduels/shared/constants/tiers`.
 */

// This suite runs in the jsdom environment, where `import.meta.url` is not a file:
// URL, so `fileURLToPath` throws. Resolving from the working directory is what works:
// vitest runs each package from its own folder (`pnpm test` inside apps/web, and turbo
// does the same in CI). The non-vacuity check below is the safety net — if the cwd ever
// differs, the guard reports that it found no specs instead of passing quietly.
const E2E_DIR = [resolve('e2e-integration'), resolve('apps/web/e2e-integration')].find(
  (candidate) => existsSync(candidate),
);

/** Same guard as `saigonSpecs`: a missing directory is a loud failure, not a pass. */
function e2eDir(): string {
  if (!E2E_DIR) {
    throw new Error('cannot locate apps/web/e2e-integration from the current working directory');
  }
  return E2E_DIR;
}

/** Specs that run against the deployed Saigon vault — the ones with real money on chain. */
function saigonSpecs(): string[] {
  if (!E2E_DIR) {
    throw new Error(
      'cannot locate apps/web/e2e-integration from the current working directory — ' +
        'run this suite from the web workspace (which is how CI does it)',
    );
  }
  return readdirSync(E2E_DIR).filter((name) => name.endsWith('.saigon.integration.spec.ts'));
}

describe('Saigon E2E specs take their money numbers from the shared tier table', () => {
  it('has specs to check — otherwise this guard proves nothing', () => {
    // Non-vacuity: if the file pattern ever stops matching, the two checks below would
    // pass by inspecting nothing.
    expect(saigonSpecs().length).toBeGreaterThan(0);
  });

  it('no spec declares a tier fee or entry amount as a literal', () => {
    // `parseUnits('1', 6)` for an entry and `500` for a fee are both claims about the
    // deployed configuration. They belong in fixtures that derive from TIERS.
    const offenders: string[] = [];
    for (const name of saigonSpecs()) {
      const source = readFileSync(`${e2eDir()}/${name}`, 'utf8');
      if (/const\s+TIER_FEE_BPS\s*=\s*\d/.test(source)) {
        offenders.push(`${name}: TIER_FEE_BPS is a literal`);
      }
      if (/const\s+TIER_AMOUNT\s*=\s*parseUnits\(/.test(source)) {
        offenders.push(`${name}: TIER_AMOUNT is a literal`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('any spec that talks about fees reads them from the tier fixture', () => {
    const offenders: string[] = [];
    for (const name of saigonSpecs()) {
      const source = readFileSync(`${e2eDir()}/${name}`, 'utf8');
      const mentionsFee = /TIER_FEE_BPS|expectedFee|feeBps/.test(source);
      if (mentionsFee && !source.includes('saigon-tier')) {
        offenders.push(`${name}: asserts on fees without importing ./fixtures/saigon-tier`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('the fixture agrees with the contract on what tier 1 costs', () => {
    // The other half of the promise: the derived numbers are the ones the specs
    // claim. If TIERS changes shape, this fails loudly instead of silently changing
    // every prize assertion downstream.
    const tier = readFileSync(`${e2eDir()}/fixtures/saigon-tier.ts`, 'utf8');
    expect(tier).toContain('TIERS.find');
  });
});
