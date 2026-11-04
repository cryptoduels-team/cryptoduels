/**
 * Gate ledger — records what every hook gate actually did.
 *
 * The problem this solves: a repository can accumulate twenty gates and still
 * have no idea which of them ever fire. A gate that never blocks is
 * indistinguishable from a gate that is broken, and Birgitta Boeckeler names
 * exactly this as the open question of harness engineering — "If sensors never
 * fire, is that a sign of high quality or inadequate detection mechanisms?"
 * (martinfowler.com, "Harness engineering for coding agent users", Apr 2026).
 *
 * Design constraints, all measured:
 *   - It runs inside a blocking git hook, so recording must cost microseconds.
 *     The shell side appends one tab-separated line with `printf`; no node
 *     process is spawned per gate (that would be ~60 ms each, more than the
 *     gates themselves).
 *   - It must never break the hook. A ledger write failure is swallowed.
 *   - The ledger lives under `.git/`, so it is per-clone and never committed.
 *
 * Format: ISO_TIMESTAMP \t GATE \t OUTCOME \t DETAIL
 *   outcome is one of: pass | find | skip
 */
import { appendFileSync, readFileSync } from 'node:fs';

/** Outcomes a gate can record. `find` means it reported something and blocked. */
export const OUTCOMES = ['pass', 'find', 'skip'];

/** Default location: inside .git, so the ledger never reaches a commit. */
export function ledgerPath(gitDir = '.git') {
  return `${gitDir}/gate-ledger.tsv`;
}

/** Append one line. Never throws: a broken ledger must not block a commit. */
export function recordGate(line, path) {
  const fields = line.split('\t');
  if (fields.length < 3) return false;
  try {
    appendFileSync(path, `${line}\n`, 'utf8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Aggregate the ledger per gate.
 *
 * Returns one row per gate, including gates that have never been seen — the
 * caller passes the expected gate names so silence is visible rather than
 * absent.
 */
export function summarizeGates(ledgerText, expectedGates = []) {
  const byGate = new Map();
  for (const name of expectedGates) {
    byGate.set(name, { gate: name, runs: 0, pass: 0, find: 0, skip: 0, lastSeen: undefined });
  }

  for (const raw of ledgerText.split('\n')) {
    const line = raw.trim();
    if (line === '') continue;
    const [timestamp, gate, outcome] = line.split('\t');
    if (gate === undefined || outcome === undefined) continue;
    if (!OUTCOMES.includes(outcome)) continue;
    const row = byGate.get(gate) ?? {
      gate,
      runs: 0,
      pass: 0,
      find: 0,
      skip: 0,
      lastSeen: undefined,
    };
    byGate.set(gate, row);
    if (outcome !== 'skip') row.runs += 1;
    row[outcome] += 1;
    if (timestamp !== undefined && (row.lastSeen === undefined || timestamp > row.lastSeen)) {
      row.lastSeen = timestamp;
    }
  }

  return [...byGate.values()].sort((a, b) => a.gate.localeCompare(b.gate));
}

/** Read the ledger, tolerating a missing file. */
export function readLedger(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

/**
 * A gate that has run but never found anything is the one worth looking at:
 * either it is doing its job perfectly or it stopped detecting. The report
 * cannot tell which, so it names them instead of implying health.
 */
export function silentGates(rows, minRuns = 5) {
  return rows.filter((row) => row.runs >= minRuns && row.find === 0 && row.skip === 0);
}
