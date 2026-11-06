/**
 * Gate ledger report — which hook gates actually fire.
 *
 * Run: node scripts/hooks/gate-report.mjs [--ledger <path>]
 */
import { ledgerPath, readLedger, silentGates, summarizeGates } from './gate-ledger.mjs';

/** Gates wired into the hooks. Listed so a gate that never ran is visible. */
export const KNOWN_GATES = [
  'staged-token-size',
  'trajectory',
  'biome-staged',
  'new-deps',
  'build-scripts-allowlist',
  'railway-iac',
  'allowlist-expiry',
  'skip-todo',
  'storage-drift',
  'doc-classes',
  'solhint',
  'aderyn',
  'gga',
  'trufflehog',
  'type-check',
  'subgraph-build',
  'affected-tests',
  'dead-code',
  'semgrep',
];

function parseArgs(argv) {
  const options = { ledger: undefined };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--ledger') options.ledger = argv[++i];
  }
  return options;
}

function pad(value, width) {
  return String(value).padEnd(width);
}

export function formatReport(rows, minRuns = 5) {
  const silent = new Set(silentGates(rows, minRuns).map((row) => row.gate));
  const lines = [
    `${pad('GATE', 26)} ${pad('RUNS', 6)} ${pad('FIND', 6)} ${pad('SKIP', 6)} LAST SEEN`,
  ];
  for (const row of rows) {
    const flag = silent.has(row.gate) ? '  <- never found anything' : '';
    lines.push(
      `${pad(row.gate, 26)} ${pad(row.runs, 6)} ${pad(row.find, 6)} ${pad(row.skip, 6)} ${row.lastSeen ?? 'never'}${flag}`,
    );
  }
  const totalRuns = rows.reduce((sum, row) => sum + row.runs, 0);
  const totalFinds = rows.reduce((sum, row) => sum + row.find, 0);
  lines.push('');
  lines.push(`${totalRuns} gate run(s), ${totalFinds} finding(s).`);
  if (silent.size > 0) {
    lines.push(
      `${silent.size} gate(s) ran at least ${minRuns} times without ever finding anything: ` +
        `${[...silent].join(', ')}.`,
    );
    lines.push(
      'That is either a clean codebase or a broken detector; the ledger cannot tell which.',
    );
  }
  return lines.join('\n');
}

export function run(argv = process.argv.slice(2), env = process.env) {
  const options = parseArgs(argv);
  const path = options.ledger ?? ledgerPath(env.GIT_DIR ?? '.git');
  const text = readLedger(path);
  if (text.trim() === '') {
    console.error(
      `No gate activity recorded yet (${path}). The ledger fills as hooks run; nothing to report.`,
    );
    return 0;
  }
  console.log(formatReport(summarizeGates(text, KNOWN_GATES)));
  return 0;
}

if (process.argv[1]?.endsWith('gate-report.mjs')) {
  try {
    process.exit(run());
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
