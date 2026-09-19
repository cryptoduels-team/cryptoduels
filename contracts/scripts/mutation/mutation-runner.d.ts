/**
 * L2 — Mutation runner: orchestrates per-mutant backup/swap/test/restore.
 *
 * Crash-safety guarantees:
 *   1. Original file is ALWAYS restored — `try { swap; test } finally { restore }`
 *   2. SIGINT/SIGTERM during a run restores the in-flight file BEFORE process
 *      exit. The handler uses `writeFileSync` so the restore lands before
 *      `process.exit()` returns (no race with libuv async work).
 *   3. The runner tracks an explicit `state` flag; the signal handler restores
 *      whenever state ∈ {swapping, testing} — covering the worst case where
 *      the swap may have already touched disk before the signal arrived.
 *   4. Hard timeout per mutant kills the test child process tree (taskkill
 *      /T /F on Windows; SIGKILL elsewhere) and classifies INDETERMINATE.
 *      Killing only the cmd.exe shim leaves grandchildren orphaned, which
 *      then hold file locks and break restore with EBUSY.
 *   5. Pre-flight check rejects a dirty working tree against any target file.
 *      Without this, an in-progress edit could be silently overwritten by a
 *      restore from the stale snapshot captured at L1 time.
 *
 * The runner is agnostic about how mutants are produced — it consumes Mutant[]
 * from any L1 (Gambit, Vertigo-rs, hand-crafted). This is the swap point.
 */
import { type Mutant, type MutantOutcome, type RunnerConfig, type RunResult } from './types.js';
export interface RunMutationCampaignOptions {
    mutants: readonly Mutant[];
    config: RunnerConfig;
    /** Target file label for the report header (e.g. "contracts/CryptoDuelsVault.sol"). */
    targetFile: string;
    /** Optional progress callback — called after each mutant completes. */
    onProgress?: (index: number, total: number, outcome: MutantOutcome) => void;
}
export declare function runMutationCampaign(opts: RunMutationCampaignOptions): Promise<RunResult>;
//# sourceMappingURL=mutation-runner.d.ts.map