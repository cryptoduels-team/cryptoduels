// ci-local.stages.mjs — the ci:local gate's stage table (data, ADR-0039).
// Consumed by ci-local.mjs and pinned by scripts/ci-local.stages.test.mjs.

/**
 * One stage of the local gate.
 *
 * @typedef {object} Stage
 * @property {string} name — unique stage name (used by --only, results and the contracts fallback)
 * @property {string} cwd — working directory, absolute or relative to the repo root
 * @property {string} cmd — exact command line, executed via shell
 * @property {boolean} linux — true means the stage runs only on a Linux runner
 * @property {(() => string | null | undefined) | null} skipIf — custom skip guard; a returned string is the skip reason
 * @property {string} [group] — stages sharing a group never run concurrently
 * @property {string} [fallbackCmd] — diagnostic fallback run when the stage fails with a real exit code (no signal); the stage stays FAIL either way
 * @property {number} [timeoutMs] — per-stage watchdog budget in ms (default 20 min); the child is killed on expiry and the stage FAILs
 */

// The contracts diagnostic fallback lives in the stage table (the contracts
// stage's fallbackCmd) and this constant is the runner's fallback for
// synthetic stages. pnpm exec resolves the workspace-pinned binary — never
// npx.
const DEFAULT_FALLBACK_CMD = 'pnpm exec hardhat test --no-compile';

// The gate itself. Direct `pnpm --filter <pkg> test:coverage` calls instead
// of `turbo run test:coverage --force` (ADR-0039): one instrumented run per
// package, thresholds on that same run, no turbo cache left to lie behind.
// The table is frozen and pinned by scripts/ci-local.stages.test.mjs, which
// the gate runs itself as the gate-pins stage: the enumeration guard fails
// the pin suite when a workspace package gains a test:coverage script that
// no stage runs, and a weakening edit to the table fails the gate itself.
/** @type {Stage[]} */
export const STAGES = Object.freeze(
  [
    {
      name: 'type-check',
      cwd: '.',
      cmd: 'pnpm -w turbo run type-check',
      linux: false,
      skipIf: null,
    },
    { name: 'lint', cwd: '.', cmd: 'pnpm biome check .', linux: false, skipIf: null },
    {
      name: 'layers',
      cwd: '.',
      cmd: 'node scripts/check-layer-imports.mjs',
      linux: false,
      skipIf: null,
    },
    {
      // The ratchet only ratchets if the gate runs it: this stage keeps the
      // test-hygiene violation budget from accumulating on main.
      name: 'test-hygiene',
      cwd: '.',
      cmd: 'node scripts/check-test-hygiene.mjs',
      linux: false,
      skipIf: null,
    },
    {
      // ADR-PER (AGENTS.md §Seguridad): every ADR new or modified in the
      // branch range carries a complete PER section. Runs its own pin suite
      // first, the same way the alerts stage does.
      name: 'adr-per',
      cwd: '.',
      cmd: 'node --test scripts/check-adr-per.test.mjs && node scripts/check-adr-per.mjs',
      linux: false,
      skipIf: null,
    },
    {
      // The gate runs its own pin suite: an edit to the table that weakens
      // the gate fails the gate itself. The operator-nonce and
      // coordinator-parity suites ride along: their package.json entries
      // (test:operator-nonce / test:coordinator-parity) are otherwise only
      // reachable via test:hooks. No group — it spawns short-lived
      // node children, not a vitest suite.
      name: 'gate-pins',
      cwd: '.',
      cmd: 'node --test scripts/ci-local.stages.test.mjs scripts/check-operator-nonce.test.mjs scripts/check-coordinator-parity.test.mjs scripts/check-comments.test.mjs',
      linux: false,
      skipIf: null,
    },
    {
      // Verify-report ledger format: [x]+[ ] same rule id and multi-date
      // provenance (R4-K 2026-12-01, director-approved). Unit fixtures pin the
      // gate; the differential runs on the real reports in ci:local.
      name: 'verify-reports',
      cwd: '.',
      cmd: 'node --test scripts/check-verify-reports.test.mjs && node scripts/check-verify-reports.mjs',
      linux: false,
      skipIf: null,
    },
    {
      // /delete-comment protocol permanent gate: unit tests plus the
      // differential itself, so a broken gate fails ci:local, not just a push.
      name: 'comment-budget',
      cwd: '.',
      cmd: 'node scripts/check-comments.mjs',
      linux: false,
      skipIf: null,
    },
    {
      // Text-size floor (11px): any text-[Npx|Nrem] under 11px in apps/web
      // production source fails. Pins both unit suites (fixtures prove the
      // gate fails on committed, untracked, empty-listing and numeric-band
      // shapes before the gate runs on real code).
      name: 'text-floor',
      cwd: '.',
      cmd: 'node --test scripts/check-text-floor.test.mjs && node --test scripts/check-text-floor.test.r2.mjs && node scripts/check-text-floor.mjs',
      linux: false,
      skipIf: null,
    },
    {
      // Security-audit run-2 prevention: every operator-EOA writeContract
      // must carry an explicit NonceQueue nonce (allowlist with reasons).
      name: 'operator-nonce',
      cwd: '.',
      cmd: 'node scripts/check-operator-nonce.mjs',
      linux: false,
      skipIf: null,
    },
    {
      // Env doc-surface gates (incident #557 class): every env var read in
      // source is documented, and every documented URL-list parses. runGate
      // measures nothing → error (JD-A-1806-2 finding 2), so a wrong-cwd run
      // cannot look green.
      name: 'env-sync',
      cwd: '.',
      cmd: 'node --test scripts/check-env-sync.test.mjs && node scripts/check-env-sync.mjs && node scripts/check-env-format.mjs',
      linux: false,
      skipIf: null,
    },
    {
      // The alert contract only protects anything while the gate runs it: a
      // renamed log action would otherwise stay green forever.
      name: 'alerts',
      cwd: '.',
      cmd: 'node --test scripts/check-alert-contract.test.mjs scripts/sync-axiom-monitors.test.mjs scripts/lib/is-main.test.mjs && node scripts/check-alert-contract.mjs',
      linux: false,
      skipIf: null,
    },
    {
      name: 'redis-keyspace',
      cwd: '.',
      cmd: 'pnpm test:redis-keyspace',
      linux: false,
      skipIf: null,
    },
    // The instrumented vitest stages share a group so the pool never runs two
    // of them at once: concurrent runs bound the same port and failed
    // intermittently (measured 2026-11-06).
    {
      // Fused (ADR-0039): suites run once, instrumented, thresholds on the same run.
      name: 'web-tests',
      cwd: '.',
      cmd: 'pnpm --filter web test:coverage',
      linux: false,
      skipIf: null,
      group: 'tests',
    },
    {
      name: 'worker-tests',
      cwd: '.',
      cmd: 'pnpm --filter worker test:coverage',
      linux: false,
      skipIf: null,
      group: 'tests',
    },
    {
      // The shared package's vitest suite has its own instrumented run (ADR-0039).
      name: 'shared-tests',
      cwd: '.',
      cmd: 'pnpm --filter @cryptoduels/shared test:coverage',
      linux: false,
      skipIf: null,
      group: 'tests',
    },
    {
      // Fast-check invariants over saga atomicity, reaper authority and VRF
      // boundaries — fund-adjacent.
      name: 'property-tests',
      cwd: '.',
      cmd: 'pnpm --filter worker test:property',
      linux: false,
      skipIf: null,
      group: 'tests',
    },
    {
      // The tests that prove the bundle gate can fail run inside the gate.
      name: 'bundle-gate',
      cwd: '.',
      cmd: 'pnpm test:bundle',
      linux: false,
      skipIf: null,
      group: 'tests',
    },
    {
      name: 'contracts',
      cwd: 'contracts',
      cmd: 'pnpm hardhat test',
      linux: false,
      skipIf: null,
      fallbackCmd: DEFAULT_FALLBACK_CMD,
      group: 'hardhat',
    },
    {
      // Security-audit run-2 prevention: the coordinator source must match
      // the committed deploy artifact up to the dated baseline (the known
      // live drift). Shares the hardhat group: its incremental compile
      // writes the same artifacts/cache dirs as the contracts stage.
      name: 'coordinator-parity',
      cwd: '.',
      cmd: 'node scripts/check-coordinator-parity.mjs',
      linux: false,
      skipIf: null,
      group: 'hardhat',
    },
    { name: 'forge', cwd: 'contracts', cmd: 'forge test', linux: false, skipIf: null },
    {
      // Forge coverage needs its own gate slot (ADR-0039). The group 'forge'
      // serializes it with forge test: both write to the contracts out-foundry/ dir.
      name: 'contracts-coverage',
      cwd: '.',
      cmd: 'pnpm --filter @cryptoduels/contracts test:coverage',
      linux: false,
      skipIf: null,
      group: 'forge',
    },
    {
      name: 'slither',
      cwd: 'contracts',
      cmd: 'slither . --fail-high --exclude-dependencies',
      linux: true,
      skipIf: null,
    },
    {
      // The package's own node_modules/.bin via its scripts — pnpm, never npx.
      name: 'subgraph',
      cwd: 'subgraph',
      cmd: 'pnpm run codegen && pnpm run build && node --import tsx --test tests-node/game-name.test.ts',
      linux: false,
      skipIf: null,
    },
  ].map((s) => Object.freeze(s)),
);

export { DEFAULT_FALLBACK_CMD };
