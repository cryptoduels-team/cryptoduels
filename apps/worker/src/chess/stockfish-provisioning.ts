/**
 * Stockfish provisioning — runtime CPU variant selector + UCI handshake.
 *
 * This module is a thin, injectable layer that answers one question:
 * "Is the Stockfish binary at the given path usable on this host?"
 *
 * Architecture (three layers):
 *
 *   1. selectVariant(flags: CpuFlags) — pure function, no I/O.
 *      Reads CPU feature flags and picks the best variant.
 *
 *   2. probeStockfish(path, cpuinfo) — thin wrapper with I/O.
 *      Reads /proc/cpuinfo (or uses injected string), selects variant,
 *      then verifies the binary via UCI handshake.
 *
 *   3. getStockfishProbe(path) — application-level hook for bootstrap.
 *      Wraps probeStockfish with default cpuinfo reader, returns a
 *      { usable, variant, reason, unusableReason } that callers can log.
 *
 * The Stockfish project ships a single "universal" binary (stockfish-linux-x86-
 * 64-universal) since sf_19.  This binary covers the full x86-64 feature set
 * including AVX2, BMI2, and SSE4.1.  The variant selector exists as a documented
 * preference layer for future multi-build scenarios.
 *
 * @security The binary is validated by a UCI handshake (see verifyStockfishBinary)
 * before being reported usable.  A missing or broken binary never throws — it
 * returns { usable: false, reason } so that engine detection stays OFF without
 * crashing the worker.
 */

import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// ── Types ──────────────────────────────────────────────────────────────

export interface CpuFlags {
  readonly avx2?: boolean;
  readonly bmi2?: boolean;
  readonly sse41?: boolean;
  readonly x86_64?: boolean;
}

export interface ProbeResult {
  readonly variant: string;
  readonly reason: string;
  readonly usable: boolean;
  readonly unusableReason?: string;
}

// ── Layer 1: pure selector (no I/O) ──────────────────────────────────

/**
 * Select the best Stockfish variant given CPU flags.
 *
 * Preference order:
 *   1. AVX2 + BMI2 → "universal" (optimal, covers all instructions)
 *   2. SSE4.1 only → "universal" (fallback, still good)
 *   3. x86_64 only → "universal" (generic, works on all x86_64)
 *   4. No x86_64 → empty variant (no suitable build available)
 *
 * Returns the variant name and the reason for selection.
 */
export function selectVariant(flags: CpuFlags): { variant: string; reason: string } {
  if (flags.avx2 && flags.bmi2) {
    return {
      variant: 'universal',
      reason: 'Host supports AVX2+BMI2 — using universal binary (optimal performance)',
    };
  }
  if (flags.sse41) {
    return {
      variant: 'universal',
      reason: 'Host supports SSE4.1 — using universal binary (fallback variant)',
    };
  }
  if (flags.x86_64) {
    return {
      variant: 'universal',
      reason: 'Host is x86_64 (no special feature flags) — using universal binary',
    };
  }
  return {
    variant: '',
    reason: 'No x86_64 CPU detected — cannot select a suitable Stockfish variant',
  };
}

/** Parse /proc/cpuinfo content into a CpuFlags object. */
export function parseCpuFlags(cpuinfo: string): CpuFlags {
  const flagsLine = cpuinfo.match(/flags\s*:\s*(.+)/i)?.[1] || '';
  const flags = flagsLine.split(/\s+/).map((f) => f.toLowerCase());
  return {
    avx2: flags.includes('avx2'),
    bmi2: flags.includes('bmi2'),
    sse41: flags.includes('sse4_1') || flags.includes('sse41'),
    x86_64: flags.includes('lm'), // "lm" = long mode = x86_64
  };
}

// ── Layer 2: UCI handshake (bounded I/O) ─────────────────────────────

/**
 * Verify that the binary at `path` speaks UCI by sending `uci` and reading
 * `uciok`.  Bounded: 2-second timeout, 4 KB output cap.
 *
 * Returns true if the handshake succeeds, false otherwise.
 * Never throws — returns false for any error.
 */
export async function verifyStockfishBinary(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      try {
        proc.kill('SIGTERM');
      } catch {
        /* already exited */
      }
      resolve(false);
    }, 2_000);

    // The path is STOCKFISH_PATH, a deployment variable validated by
    // env-schema.ts and defaulting to empty — never user input. Flagged by the
    // Semgrep gate only after that gate was fixed to actually fail (2026-11-06).
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const proc = spawn(path, [], {
      stdio: ['pipe', 'pipe', 'ignore'],
    });

    let output = '';

    proc.stdout?.on('data', (chunk) => {
      output += chunk.toString();
      if (output.length > 4096) {
        proc.kill('SIGTERM');
      }
    });

    proc.on('spawn', () => {
      proc.stdin?.write('uci\n');
      // Give the binary a moment to respond, then close stdin.
      setTimeout(() => {
        try {
          proc.stdin?.end();
        } catch {
          /* already exited */
        }
      }, 500);
    });

    proc.on('exit', (code) => {
      clearTimeout(timeout);
      resolve(code !== null && code !== 124 && output.includes('uciok'));
    });

    proc.on('error', () => {
      clearTimeout(timeout);
      resolve(false);
    });
  });
}

// ── Layer 3: full probe (thin wrapper) ────────────────────────────────

/** Read /proc/cpuinfo (default implementation). */
export function readProcCpuinfo(): string {
  return readFileSync('/proc/cpuinfo', 'utf-8');
}

/**
 * Full probe: select variant based on CPU flags, verify the binary via UCI,
 * and return the result.
 *
 * Always non-throwing.  When the binary is unusable, returns a ProbeResult
 * with `usable: false` and a reason.
 *
 * @param stockfishPath — path to the Stockfish binary (or empty string).
 * @param cpuinfo — optional injected /proc/cpuinfo content (for tests).
 *                  Defaults to reading /proc/cpuinfo.
 */
export function probeStockfish(stockfishPath: string, cpuinfo?: string): ProbeResult {
  // Fast path: no path means no engine.
  if (!stockfishPath) {
    return {
      variant: '',
      reason: 'STOCKFISH_PATH is empty — engine detection disabled',
      usable: false,
      unusableReason: 'STOCKFISH_PATH is empty',
    };
  }

  // Read CPU flags.
  const flags =
    cpuinfo !== undefined
      ? parseCpuFlags(cpuinfo)
      : (() => {
          try {
            return parseCpuFlags(readProcCpuinfo());
          } catch {
            return {};
          }
        })();

  // Select variant.
  const { variant, reason } = selectVariant(flags);

  if (!variant) {
    return {
      variant: '',
      reason,
      usable: false,
      unusableReason: reason,
    };
  }

  // Verify the binary speaks UCI.
  const binaryOk = verifyStockfishBinarySync(stockfishPath);

  if (!binaryOk) {
    return {
      variant,
      reason,
      usable: false,
      unusableReason: `Binary at ${stockfishPath} does not speak UCI or is not executable`,
    };
  }

  return {
    variant,
    reason,
    usable: true,
  };
}

/**
 * Synchronous UCI check for use at bootstrap time.  Runs the binary in a
 * subprocess and blocks up to 2 seconds.
 */
function verifyStockfishBinarySync(path: string): boolean {
  try {
    // Same path as above: STOCKFISH_PATH from deployment config, not user input.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const result = spawnSync(path, [], {
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 2_000,
      input: 'uci\n',
      encoding: 'utf-8',
    });

    if (result.error) return false;
    if (result.status === 124) return false; // timeout
    if (result.status === null) return false; // killed

    const output = (result.stdout as string) || '';
    return output.includes('uciok');
  } catch {
    return false;
  }
}
