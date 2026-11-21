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
      // The ratchet only ratchets if something turns it. It spent months as a
      // hand-run command, and 16 violations accumulated on main with nobody
      // noticing: a gate nobody runs is documentation with a timeout.
      name: 'test-hygiene',
      cwd: '.',
      cmd: 'node scripts/check-test-hygiene.mjs',
      linux: false,
      skipIf: null,
    },
    {
      // The gate runs its own pin suite: an edit to the table that weakens
      // the gate fails the gate itself. No group — it spawns short-lived
      // node children, not a vitest suite.
      name: 'gate-pins',
      cwd: '.',
      cmd: 'node --test scripts/ci-local.stages.test.mjs',
      linux: false,
      skipIf: null,
    },
    {
      // Same reason as test-hygiene: the alert contract only protects anything
      // while it runs. A monitor whose log action was renamed stays green
      // forever, which looks exactly like a system that never fails.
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
      // packages/shared has a test:coverage script but no test:run script and no
      // stage of its own: before the fuse its suites only ran inside the
      // aggregate coverage stage. They now have their own instrumented run.
      name: 'shared-tests',
      cwd: '.',
      cmd: 'pnpm --filter @cryptoduels/shared test:coverage',
      linux: false,
      skipIf: null,
      group: 'tests',
    },
    {
      // Fast-check invariants over saga atomicity, reaper authority and VRF
      // boundaries — fund-adjacent, and red for weeks because nothing ran them.
      name: 'property-tests',
      cwd: '.',
      cmd: 'pnpm --filter worker test:property',
      linux: false,
      skipIf: null,
      group: 'tests',
    },
    {
      // The tests that prove the bundle gate can fail belong in the gate that must
      // not lie: eight node:test cases existed and nothing ran them.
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
    },
    { name: 'forge', cwd: 'contracts', cmd: 'forge test', linux: false, skipIf: null },
    {
      // Forge coverage previously only ran inside the deleted aggregate stage;
      // it needs its own gate slot. The group 'forge' serializes it with
      // forge test: both write to the contracts out-foundry/ dir.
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
