/**
 * L1 — Gambit CLI wrapper.
 *
 * Single responsibility: spawn `gambit mutate --json <config>`, parse the output
 * directory, return a typed Mutant[]. Knows nothing about test execution.
 *
 * Swap-friendly: if Vertigo-rs ships a stable Hardhat 3 release, swap this file
 * with `vertigo-cli.ts` exporting the same `generateMutants` signature.
 */

import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { GambitCliError, type Mutant } from './types.js';

export interface GenerateMutantsOptions {
  /** Absolute path to the gambit JSON config. */
  configPath: string;
  /** Working dir from which `gambit` is invoked (mutants paths are relative to here). */
  workingDir: string;
  /** Override `gambit` binary path. Defaults to `'gambit'` (PATH lookup). */
  binary?: string;
  /** Override output dir name. Gambit defaults to `gambit_out` under workingDir. */
  outputDir?: string;
}

/**
 * Gambit's results.json shape — only the fields we consume.
 * Defensive: we treat unknown fields as opaque and validate at the boundary.
 *
 * Field semantics (verified against Gambit 1.0 output, 2026-05):
 *   id          — stable mutant identifier ("1", "2", ...)
 *   description — operator label ("BinaryOpMutation", "RequireMutation", ...)
 *   name        — RELATIVE path to the mutated file under gambit_out (NOT operator)
 *   original    — relative path to the source file from the working directory
 *   sourceroot  — absolute project root, may have Windows `\\?\` long-path prefix
 *   diff        — unified diff between original and mutated content
 */
interface GambitResultEntry {
  id: string;
  name?: string;
  description?: string;
  original?: string;
  sourceroot?: string;
  diff?: string;
}

export async function generateMutants(opts: GenerateMutantsOptions): Promise<Mutant[]> {
  const binary = opts.binary ?? 'gambit';
  const outputDir = opts.outputDir ?? 'gambit_out';

  await runGambitMutate(binary, opts.configPath, opts.workingDir);

  const resultsPath = path.join(opts.workingDir, outputDir, 'gambit_results.json');
  const entries = await readResultsJson(resultsPath);

  const mutants: Mutant[] = [];
  for (const entry of entries) {
    const mutant = await materializeMutant(entry, opts.workingDir, outputDir);
    if (mutant !== null) mutants.push(mutant);
  }
  return mutants;
}

function runGambitMutate(binary: string, configPath: string, cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // Semgrep `detect-child-process` is suppressed: this is local developer
    // tooling invoked from a CLI by the engineer running the mutation campaign.
    // `binary` originates from `GenerateMutantsOptions.binary` (typed CLI arg),
    // not from network/user input. `shell: false` and arg-array form prevent
    // shell interpretation. Same threat model as `pnpm hardhat test`.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(binary, ['mutate', '--json', configPath], {
      cwd,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') {
        reject(
          new GambitCliError(
            'BINARY_NOT_FOUND',
            `Gambit binary not found at "${binary}". Install with: cargo install --git https://github.com/Certora/gambit.git --locked`,
            err,
          ),
        );
        return;
      }
      reject(
        new GambitCliError('GENERATION_FAILED', `Failed to spawn gambit: ${err.message}`, err),
      );
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new GambitCliError(
          'GENERATION_FAILED',
          `gambit mutate exited with code ${code}. Stderr: ${stderr.trim()}`,
        ),
      );
    });
  });
}

async function readResultsJson(resultsPath: string): Promise<GambitResultEntry[]> {
  let raw: string;
  try {
    raw = await readFile(resultsPath, 'utf8');
  } catch (err) {
    throw new GambitCliError(
      'OUTPUT_PARSE_FAILED',
      `Could not read gambit results at "${resultsPath}". Did Gambit run successfully?`,
      err,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new GambitCliError(
      'OUTPUT_PARSE_FAILED',
      `gambit_results.json is not valid JSON at "${resultsPath}".`,
      err,
    );
  }

  if (!Array.isArray(parsed)) {
    throw new GambitCliError(
      'OUTPUT_PARSE_FAILED',
      `gambit_results.json must be an array. Got: ${typeof parsed}`,
    );
  }
  // Per-entry validation is deferred to `materializeMutant` (typeof checks on
  // the two required fields `id` and `original`). Entries that fail validation
  // are skipped (return null) rather than crashing the whole campaign — Gambit
  // sometimes emits partial entries when the solc compile fails on a mutant.
  return parsed as GambitResultEntry[];
}

async function materializeMutant(
  entry: GambitResultEntry,
  workingDir: string,
  outputDir: string,
): Promise<Mutant | null> {
  if (typeof entry.id !== 'string' || typeof entry.original !== 'string') {
    return null;
  }

  // `entry.original` is relative to `workingDir` (where gambit ran).
  // We deliberately ignore `entry.sourceroot` because on Windows it carries the
  // `\\?\` long-path prefix which breaks downstream APIs that don't accept it.
  const originalAbsolutePath = path.resolve(workingDir, entry.original);
  const mutatedAbsolutePath = path.resolve(
    workingDir,
    outputDir,
    'mutants',
    entry.id,
    entry.original,
  );

  // Path-traversal defense: if `entry.original` contains `../../` or an
  // absolute path, `path.resolve` will produce a path outside `workingDir`.
  // The runner would then later overwrite that out-of-bounds path. We refuse
  // to materialize such a mutant — an attacker who compromised Gambit output
  // (or a misconfigured config) cannot escape the working directory.
  const workingDirWithSep = workingDir.endsWith(path.sep) ? workingDir : workingDir + path.sep;
  if (!originalAbsolutePath.startsWith(workingDirWithSep)) {
    return null;
  }

  let originalContent: string;
  let mutatedContent: string;
  try {
    originalContent = await readFile(originalAbsolutePath, 'utf8');
    mutatedContent = await readFile(mutatedAbsolutePath, 'utf8');
  } catch (err) {
    throw new GambitCliError(
      'OUTPUT_PARSE_FAILED',
      `Could not read mutant files for id=${entry.id}. Original=${originalAbsolutePath}, Mutated=${mutatedAbsolutePath}`,
      err,
    );
  }

  return {
    id: entry.id,
    filePath: originalAbsolutePath,
    originalContent,
    mutatedContent,
    operator: entry.description ?? 'unknown',
    description: entry.description,
  };
}
