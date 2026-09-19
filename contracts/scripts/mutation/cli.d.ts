#!/usr/bin/env node
/**
 * Composition root for the gambit-runner.
 *
 * Usage: node --import tsx scripts/mutation/cli.ts \
 *          --config gambit-config-vault.json \
 *          --target contracts/CryptoDuelsVault.sol \
 *          --output mutation-report.md \
 *          [--timeout-ms 60000]
 *
 * The CLI orchestrates: gambit-cli → mutation-runner → reporter → file write.
 * Returns exit code 0 if score >= threshold (when set), else 1.
 */
export {};
//# sourceMappingURL=cli.d.ts.map