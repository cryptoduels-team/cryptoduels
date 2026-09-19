/**
 * L1 — Gambit CLI wrapper.
 *
 * Single responsibility: spawn `gambit mutate --json <config>`, parse the output
 * directory, return a typed Mutant[]. Knows nothing about test execution.
 */
import { spawn } from 'node:child_process';
import { access, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { GambitCliError } from './types.js';
export async function generateMutants(opts) {
    const binary = opts.binary ?? 'gambit';
    const outputDir = opts.outputDir ?? 'gambit_out';
    await runGambitMutate(binary, opts.configPath, opts.workingDir);
    const resultsPath = path.join(opts.workingDir, outputDir, 'gambit_results.json');
    const entries = await readResultsJson(resultsPath);
    const mutants = [];
    for (const entry of entries) {
        const mutant = await materializeMutant(entry, opts.workingDir, outputDir);
        if (mutant !== null)
            mutants.push(mutant);
    }
    return mutants;
}
/**
 * Resolve the solc binary path used by Gambit without hardcoding a machine path.
 * Order: GAMBIT_SOLC env override → `solc` on PATH → hardhat's cache under the
 * user profile (mirrors where hardhat downloads compilers). Returns undefined
 * when nothing resolvable is found; Gambit can then fall back to its own lookup.
 */
export async function resolveSolc() {
    const override = process.env.GAMBIT_SOLC;
    if (override) {
        try {
            const info = await stat(override);
            if (info.isFile())
                return override;
            console.warn(`[gambit-cli] GAMBIT_SOLC is not a regular file: ${override} — ignoring`);
        }
        catch {
            // Stale/typo'd GAMBIT_SOLC: fall through so a bad override doesn't break
            // the whole campaign with a cryptic solc error.
        }
    }
    const onPath = await findOnPath('solc');
    if (onPath)
        return onPath;
    // Hardhat 3 caches compilers under %LOCALAPPDATA%\hardhat-nodejs\Cache\compilers-v3\...
    const cacheRoot = path.join(homedir(), 'AppData', 'Local', 'hardhat-nodejs', 'Cache', 'compilers-v3');
    const fromCache = await findSolcInCache(cacheRoot);
    if (fromCache)
        return fromCache;
    return undefined;
}
/** Recursively collect solc binaries from hardhat's compiler cache. */
async function findSolcInCache(root) {
    const candidates = [];
    const walk = async (dir) => {
        let entries;
        try {
            entries = await readdir(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            const name = String(entry.name);
            const full = path.join(dir, name);
            if (entry.isDirectory())
                await walk(full);
            else if (name.startsWith('solc-') && name.endsWith('.exe'))
                candidates.push(full);
        }
    };
    await walk(root);
    return candidates[0];
}
async function findOnPath(name) {
    const executableName = process.platform === 'win32' ? `${name}.exe` : name;
    const envPath = process.env.PATH ?? '';
    for (const dir of envPath.split(path.delimiter)) {
        if (!dir)
            continue;
        const candidate = path.join(dir, executableName);
        try {
            await access(candidate);
            return candidate;
        }
        catch {
            /* keep looking */
        }
    }
    return undefined;
}
async function runGambitMutate(binary, configPath, cwd) {
    const configArg = await rewriteSolcConfig(configPath);
    // Semgrep `detect-child-process` is suppressed: this is local developer
    // tooling invoked from a CLI by the engineer running the mutation campaign.
    // `binary` originates from `GenerateMutantsOptions.binary` (typed CLI arg),
    // not from network/user input. `shell: false` and arg-array form prevent
    // shell interpretation. Same threat model as `pnpm hardhat test`.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(binary, ['mutate', '--json', configArg.path], {
        cwd,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8');
    });
    let cleaned = false;
    const cleanup = async (retried = false) => {
        if (cleaned || !configArg.tmpDir)
            return;
        try {
            await rm(configArg.tmpDir, { recursive: true, force: true });
            cleaned = true;
        }
        catch (err) {
            const error = err;
            if (!retried) {
                // One retry: transient locks (AV scan, WSL FS) often clear quickly.
                await new Promise((r) => setTimeout(r, 250));
                await cleanup(true);
                return;
            }
            console.warn(`[gambit-cli] failed to clean temp dir ${configArg.tmpDir}: ${error.message}`);
            cleaned = true; // don't loop forever; the dir is already orphaned either way
        }
    };
    return new Promise((resolve, reject) => {
        child.on('error', (err) => {
            void cleanup();
            if (err.code === 'ENOENT') {
                reject(new GambitCliError('BINARY_NOT_FOUND', `Gambit binary not found at "${binary}". Install with: cargo install --git https://github.com/Certora/gambit.git --locked`, err));
                return;
            }
            reject(new GambitCliError('GENERATION_FAILED', `Failed to spawn gambit: ${err.message}`, err));
        });
        child.on('close', (code) => {
            void cleanup();
            if (code === 0) {
                resolve();
                return;
            }
            reject(new GambitCliError('GENERATION_FAILED', `gambit mutate exited with code ${code}. Stderr: ${stderr.trim()}`));
        });
    });
}
async function rewriteSolcConfig(configPath) {
    const solc = await resolveSolc();
    if (!solc) {
        console.warn('[gambit-cli] solc binary not resolved via GAMBIT_SOLC/PATH/hardhat cache — ' +
            'gambit config keeps its placeholder and Gambit may fail with a cryptic solc error');
        return { path: configPath, tmpDir: undefined };
    }
    let tmpDir;
    try {
        const raw = await readFile(configPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed))
            return { path: configPath, tmpDir: undefined };
        tmpDir = await mkdtemp(path.join(tmpdir(), 'gambit-'));
        const configFile = path.join(tmpDir, 'gambit-config.json');
        const rewritten = parsed.map((entry) => {
            if (entry && typeof entry === 'object' && 'solc' in entry) {
                return { ...entry, solc };
            }
            return entry;
        });
        await writeFile(configFile, JSON.stringify(rewritten, null, 2), 'utf8');
        return { path: configFile, tmpDir };
    }
    catch (err) {
        // Temp config creation failed (permissions, disk full) — fall back to the
        // committed config so the campaign still runs with a surfaced solc error.
        if (tmpDir) {
            await rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
        }
        return { path: configPath, tmpDir: undefined };
    }
}
async function readResultsJson(resultsPath) {
    let raw;
    try {
        raw = await readFile(resultsPath, 'utf8');
    }
    catch (err) {
        throw new GambitCliError('OUTPUT_PARSE_FAILED', `Could not read gambit results at "${resultsPath}". Did Gambit run successfully?`, err);
    }
    let parsed;
    try {
        parsed = JSON.parse(raw);
    }
    catch (err) {
        throw new GambitCliError('OUTPUT_PARSE_FAILED', `gambit_results.json is not valid JSON at "${resultsPath}".`, err);
    }
    if (!Array.isArray(parsed)) {
        throw new GambitCliError('OUTPUT_PARSE_FAILED', `gambit_results.json must be an array. Got: ${typeof parsed}`);
    }
    // Per-entry validation is deferred to `materializeMutant` (typeof checks on
    // the two required fields `id` and `original`). Entries that fail validation
    // are skipped (return null) rather than crashing the whole campaign — Gambit
    // sometimes emits partial entries when the solc compile fails on a mutant.
    return parsed;
}
async function materializeMutant(entry, workingDir, outputDir) {
    if (typeof entry.id !== 'string' || typeof entry.original !== 'string') {
        return null;
    }
    // `entry.original` is relative to `workingDir` (where gambit ran).
    // We deliberately ignore `entry.sourceroot` because on Windows it carries the
    // `\\?\` long-path prefix which breaks downstream APIs that don't accept it.
    const originalAbsolutePath = path.resolve(workingDir, entry.original);
    const mutatedAbsolutePath = path.resolve(workingDir, outputDir, 'mutants', entry.id, entry.original);
    // Path-traversal defense: if `entry.original` contains `../../` or an
    // absolute path, `path.resolve` will produce a path outside `workingDir`.
    // The runner would then later overwrite that out-of-bounds path. We refuse
    // to materialize such a mutant — an attacker who compromised Gambit output
    // (or a misconfigured config) cannot escape the working directory.
    const workingDirWithSep = workingDir.endsWith(path.sep) ? workingDir : workingDir + path.sep;
    if (!originalAbsolutePath.startsWith(workingDirWithSep)) {
        return null;
    }
    let originalContent;
    let mutatedContent;
    try {
        originalContent = await readFile(originalAbsolutePath, 'utf8');
        mutatedContent = await readFile(mutatedAbsolutePath, 'utf8');
    }
    catch (err) {
        throw new GambitCliError('OUTPUT_PARSE_FAILED', `Could not read mutant files for id=${entry.id}. Original=${originalAbsolutePath}, Mutated=${mutatedAbsolutePath}`, err);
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
//# sourceMappingURL=gambit-cli.js.map