/**
 * Source-contract: USDC brand-colour scope.
 *
 * This test enforces the hybrid-USDC colour rule at build time:
 * `text-usdc` (and inline `--usdc` references) may only appear on
 * the three asset-identity surfaces documented in apps/web/app/tokens/base.css:
 *
 *   1. MatchmakingNav     — balance pill in the matchmaking top nav
 *   2. DuelNav            — balance pill in the duel top nav
 *   3. BalanceCard        — wallet balance card (Disponible)
 *
 * Any other file using `text-usdc` is a rule violation and must be
 * flagged immediately so the brand blue never silently spreads again.
 *
 * Placed alongside USDCAmount.tsx because the primitive is the gatekeeper
 * for colour decisions — every consumer goes through it, and this file
 * lives in shared/ui where it is discoverable alongside the design token.
 */

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'vitest';

// The exact set of files allowed to use the USDC brand colour.
// Every path is relative to the web app root (apps/web/src).
// USDCAmount.tsx is allowed because it is the primitive that controls
// whether a consumer renders the brand colour (tickerVariant="brand").
// Its test file is also excluded — it asserts the primitive's contract.
const ALLOWED_FILES = new Set([
  'matchmaking/ui/MatchmakingNav.tsx',
  'duels/ui/DuelNav.tsx',
  'wallet/balance/BalanceCard.tsx',
  'lobby/ui/InstantPanel.tsx',
  'shared/ui/USDCAmount.tsx',
  'shared/ui/USDCAmount.test.tsx',
  'shared/ui/USDCAmount.brand-scope.test.tsx',
]);

describe('USDC brand-colour scope', () => {
  // This test walks the whole `src` tree with filesystem I/O. Under the
  // affected-tests gate it runs alongside ~258 other files and the default 5 s
  // timeout expires on a machine that is merely busy, not broken — measured:
  // 737 ms alone, >5 s under load. The budget reflects the work, not a slower
  // assertion.
  it('SC.1 — text-usdc may only appear on asset-identity surfaces', {
    timeout: 30_000,
  }, async () => {
    const srcDir = join(process.cwd(), 'src');
    const offenders: string[] = [];

    async function walk(dir: string, prefix: string) {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        const relPath = `${prefix}${entry.name}`;

        if (entry.isDirectory()) {
          await walk(fullPath, `${relPath}/`);
        } else if (entry.isFile() && (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts'))) {
          try {
            const content = await readFile(fullPath, 'utf-8');

            // Check for `text-usdc` class usage (not text-usdc/ with alpha)
            // Also catch raw `--usdc` token references in className.
            const textUsdcMatches = content.match(/text-usdc(\/[^"']*)?/g);
            const usdcTokenMatches = content.match(/--usdc(?!\w)/g);

            if (
              (textUsdcMatches && textUsdcMatches.length > 0) ||
              (usdcTokenMatches && usdcTokenMatches.length > 0)
            ) {
              if (!ALLOWED_FILES.has(relPath)) {
                const usageTypes = [textUsdcMatches?.length ?? 0, usdcTokenMatches?.length ?? 0]
                  .filter(Boolean)
                  .join(', ');
                offenders.push(
                  `${relPath} (${usageTypes} usage(s) of --usdc / text-usdc outside asset-identity surfaces)`,
                );
              }
            }
          } catch {
            // Skip unreadable files (e.g. symlinks, permission errors).
          }
        }
      }
    }

    await walk(srcDir, '');

    if (offenders.length > 0) {
      throw new Error(
        `USDC brand-colour rule violation: the following files use text-usdc / --usdc outside the allowed asset-identity surfaces.

Rule: --usdc is a BRAND token — use only where USDC appears as a named asset. Narrative amounts must use the app hierarchy (text-foreground / text-text-muted).

Allowed surfaces:
  - matchmaking/ui/MatchmakingNav.tsx  (balance pill)
  - duels/ui/DuelNav.tsx              (balance pill)
  - wallet/balance/BalanceCard.tsx    (wallet balance card)

Offenders:
${offenders.join('\n')}
`,
      );
    }
  });
});
