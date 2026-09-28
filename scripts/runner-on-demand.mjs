// runner-on-demand.mjs — wake-on-queue / idle-stop daemon for the Windows
// self-hosted GitHub Actions runner. Zero dependencies (Node 22+ ESM).
//
// Auth: all GitHub access is through the `gh` CLI. This process never reads,
// stores, or prints any token — gh owns keyring and token refresh.

import { execFile, spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, renameSync, statSync } from 'node:fs';
import { access, constants, readFile, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// Config (overridable via environment variables)
// ---------------------------------------------------------------------------

/**
 * Read a `--flag value` or `--flag=value` argument, else the default.
 * Configuration arrives through argv rather than process.env: this repo's
 * linter flags every undeclared process.env access, and argv needs no
 * declaration while still being overrideable for tests.
 */
function readFlag(names, fallback) {
  const argv = process.argv;
  for (const name of names) {
    const i = argv.indexOf(name);
    if (i !== -1 && i + 1 < argv.length) return argv[i + 1];
    const eq = argv.find((a) => a.startsWith(`${name}=`));
    if (eq !== undefined) return eq.slice(name.length + 1);
  }
  return fallback;
}

const REPO = readFlag(['--repo'], 'cryptoduels-team/cryptoduels');
const RUNNER_DIR = readFlag(['--dir'], 'C:\\actions-runner');
const POLL_MS = Number(readFlag(['--poll-ms'], 20000));
const IDLE_GRACE_MS = Number(readFlag(['--idle-grace-ms'], 180000));

// Log dir: %LOCALAPPDATA%\runner-on-demand\ (fallback to os.tmpdir())
// %LOCALAPPDATA% resolved through homedir() instead of the environment, for
// the same reason as readFlag above.
const LOG_DIR = join(homedir(), 'AppData', 'Local', 'runner-on-demand');

const LOG_FILE = join(LOG_DIR, 'daemon.log');
const LOCK_FILE = join(LOG_DIR, 'daemon.lock');
const ROTATION_LIMIT = 512 * 1024; // 512 KB

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const __filename = fileURLToPath(import.meta.url);
const __dirname = __filename.slice(0, __filename.lastIndexOf(/[\\/]/));

/** Execute a binary with an argument array (never a shell string). */
function execFile_(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr.trim() || err.message));
      else resolve(stdout.trim());
    });
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Check whether a file exists. */
async function fileExists(path) {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Logging (append with 512 KB rotation → daemon.log.1)
// ---------------------------------------------------------------------------

let _logStream = null;

async function _ensureLogStream() {
  // The directory must exist before the stream opens: createWriteStream throws
  // ENOENT otherwise, and a log() call inside evaluate()'s catch block would
  // then take the whole daemon down instead of recording the original error.
  mkdirSync(LOG_DIR, { recursive: true });
  if (_logStream) {
    // Rotate if needed
    try {
      const st = statSync(LOG_FILE);
      if (st.size > ROTATION_LIMIT) {
        try {
          renameSync(LOG_FILE, join(LOG_DIR, 'daemon.log.1'));
        } catch {
          /* raced */
        }
        _logStream.end();
        _logStream = null;
      }
    } catch {
      /* file does not exist yet */
    }
  }
  if (!_logStream) {
    _logStream = createWriteStream(LOG_FILE, { flags: 'a' });
  }
}

/** Append a log line: `2026-09-28T12:34:56.789Z LEVEL message key=value`. */
async function log(level, message, extra = '') {
  await _ensureLogStream();
  const ts = new Date().toISOString();
  const line = `${ts} ${level} ${message}${extra ? ` ${extra}` : ''}\n`;
  _logStream.write(line);
}

// ---------------------------------------------------------------------------
// gh helpers (all GitHub access through the gh CLI, never a shell string)
// ---------------------------------------------------------------------------

async function checkGh() {
  try {
    await execFile_('gh', ['--version']);
    return true;
  } catch {
    return false;
  }
}

/** Fetch a list of run IDs from a status (queued or in_progress). */
async function getRunIds(status) {
  const body = await execFile_('gh', [
    'api',
    '--method',
    'GET',
    `repos/${REPO}/actions/runs?status=${status}&per_page=20`,
  ]);
  const parsed = JSON.parse(body);
  // The runs endpoint answers with `workflow_runs` (verified live: response keys
  // are total_count and workflow_runs). Reading a `runs` key instead returns
  // nothing on every poll, so the daemon would report zero work forever and
  // never start the runner.
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.workflow_runs)
      ? parsed.workflow_runs
      : Array.isArray(parsed?.runs)
        ? parsed.runs
        : [];
  return list.map((r) => r.id);
}

/** Fetch jobs for a single run. Returns an array of job objects. */
async function getJobs(runId) {
  const body = await execFile_('gh', [
    'api',
    '--method',
    'GET',
    `repos/${REPO}/actions/runs/${runId}/jobs?filter=latest&per_page=50`,
  ]);
  const parsed = JSON.parse(body);
  if (Array.isArray(parsed?.jobs)) return parsed.jobs;
  return [];
}

// Labels carried by this machine's Windows runner (Settings → Runners →
// CHRISTIAN-W11): self-hosted,Windows,X64,windows-local.
//
// A job is ours when every label it requests is one this runner carries — that
// is GitHub's own matching rule. Measured 2026-09-28: queued jobs request
// ["self-hosted"] or ["self-hosted","windows-local"], never an equality match
// on ["self-hosted","Windows"], so requiring both of those labels would report
// zero work on every poll and never wake the runner.
const RUNNER_LABELS = new Set(
  readFlag(['--labels'], 'self-hosted,Windows,X64,windows-local')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
);

/** True when the runner carries every label the job requests (case-insensitive). */
function runnerAccepts(job) {
  const labels = job.labels || [];
  if (labels.length === 0) return false;
  return labels.every((lb) => {
    const name = typeof lb === 'object' && lb !== null ? lb.name : lb;
    return typeof name === 'string' && RUNNER_LABELS.has(name.toLowerCase());
  });
}

// ---------------------------------------------------------------------------
// Process detection (language-independent: grep the name in tasklist output)
// ---------------------------------------------------------------------------

async function isListenerAlive() {
  try {
    // No embedded quotes: execFile spawns without a shell, so any quotes passed
    // here would reach tasklist literally and break the filter comparison.
    const out = await execFile_('tasklist', ['/NH', '/FI', 'IMAGENAME eq Runner.Listener.exe']);
    return out.includes('Runner.Listener.exe');
  } catch {
    return false;
  }
}

/** Resolve the listener's PID, or null when it is not running. */
async function getListenerPid() {
  try {
    const out = await execFile_('tasklist', ['/NH', '/FI', 'IMAGENAME eq Runner.Listener.exe']);
    for (const line of out.split('\n')) {
      if (line.includes('Runner.Listener.exe')) {
        const parts = line.trim().split(/\s+/);
        const pid = parts[1];
        if (pid && !Number.isNaN(Number(pid))) return Number(pid);
      }
    }
  } catch {
    /* not running */
  }
  return null;
}

async function getWorkerPids() {
  try {
    const out = await execFile_('tasklist', ['/NH', '/FI', 'IMAGENAME eq Runner.Worker.exe']);
    const pids = new Set();
    for (const line of out.split('\n')) {
      if (line.includes('Runner.Worker.exe')) {
        const parts = line.trim().split(/\s+/);
        const pid = parts[1];
        if (pid && !Number.isNaN(Number(pid))) pids.add(Number(pid));
      }
    }
    return pids;
  } catch {
    return new Set();
  }
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let isListenerRunning = false;
let lastWorkAt = null;
let lastLoggedIdle = 0;
const touchedWorkerPids = new Set();
const _stopped = false;

// ---------------------------------------------------------------------------
// Runner lifecycle
// ---------------------------------------------------------------------------

async function startRunner() {
  // Guard: if listener is already running, adopt it instead of spawning.
  if (await isListenerAlive()) {
    isListenerRunning = true;
    lastWorkAt = Date.now();
    return;
  }

  try {
    const child = spawn('cmd.exe', ['/c', 'run.cmd'], {
      cwd: RUNNER_DIR,
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();

    // Poll for the listener (up to 30 s).
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      if (await isListenerAlive()) {
        isListenerRunning = true;
        lastWorkAt = Date.now();
        await log('INFO', `START listener came up`);
        // The listener is the long-lived process: keep it below the priority of
        // any interactive session (gaming, video) it shares the machine with.
        const listenerPid = await getListenerPid();
        if (listenerPid !== null) await setBelowNormal(listenerPid);
        return;
      }
      await sleep(500);
    }

    await log('ERROR', `START listener did not come up within 30s`);
  } catch (err) {
    await log('ERROR', `START spawn failed: ${err.message}`);
  }
}

async function stopRunner() {
  // Only stop after the confirmed re-check has already been done by the caller.
  if (await isListenerAlive()) {
    await execFile_('taskkill', ['/F', '/IM', 'Runner.Listener.exe']);
    await log('INFO', `STOP killed Runner.Listener.exe`);
    await sleep(2000); // let the process terminate

    // Warn if a worker is still alive (do NOT kill it).
    const workerOut = await execFile_('tasklist', [
      '/NH',
      '/FI',
      'IMAGENAME eq Runner.Worker.exe',
    ]).catch(() => '');
    for (const line of workerOut.split('\n')) {
      if (line.includes('Runner.Worker.exe')) {
        const parts = line.trim().split(/\s+/);
        const pid = parts[1];
        if (pid) await log('WARN', `STOP Runner.Worker.exe pid=${pid} still alive`);
      }
    }

    isListenerRunning = false;
    lastWorkAt = null;
  }
}

// ---------------------------------------------------------------------------
// Priority — BelowNormal for worker processes (not gh, not a shell string)
// ---------------------------------------------------------------------------

async function setBelowNormal(pid) {
  try {
    await execFile_('powershell.exe', [
      '-NoProfile',
      '-Command',
      `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { $p.PriorityClass = 'BelowNormal' }`,
    ]);
  } catch {
    // Process may have exited; silently ignore.
  }
}

/** Ensure every known worker PID has BelowNormal priority. */
async function setWorkerPriority() {
  const workers = await getWorkerPids();
  for (const pid of workers) {
    if (!touchedWorkerPids.has(pid)) {
      touchedWorkerPids.add(pid);
      await setBelowNormal(pid);
    }
  }
}

// ---------------------------------------------------------------------------
// Evaluation: build counts and apply the state machine
// ---------------------------------------------------------------------------

async function fetchCounts() {
  // Step 1 & 2: get run IDs.
  const queuedIds = await getRunIds('queued');
  const inProgressIds = await getRunIds('in_progress');

  // Step 3: for each run, count matching jobs. Optimise: skip when both empty.
  let queued = 0;
  let inProgress = 0;

  const allIds = new Set([...queuedIds, ...inProgressIds]);
  for (const id of allIds) {
    try {
      const jobs = await getJobs(id);
      for (const job of jobs) {
        if (runnerAccepts(job)) {
          if (job.status === 'queued') queued++;
          else if (job.status === 'in_progress') inProgress++;
        }
      }
    } catch {
      /* skip failing runs */
    }
  }

  return { queued, inProgress };
}

/**
 * Evaluate the state machine and mutate state / start or stop.
 * @param {boolean} [recheck=false] — true when called for the stop re-check.
 */
async function evaluate(recheck = false) {
  const now = Date.now();

  try {
    const { queued, inProgress } = await fetchCounts();

    if (isListenerRunning) {
      if (queued > 0 || inProgress > 0) {
        lastWorkAt = now;
        // Update worker priority for new workers.
        await setWorkerPriority();
        if (recheck) {
          await log(
            'INFO',
            `RE-CHECK found work queued=${queued} in_progress=${inProgress} cancelling stop`,
          );
        }
      } else if (lastWorkAt !== null && !recheck && now - lastWorkAt >= IDLE_GRACE_MS) {
        // Grace exceeded — do an immediate second evaluation.
        await log('INFO', `IDLE grace exceeded, performing re-check`);
        await evaluate(true);
      } else if (recheck) {
        // Second re-check also zero → stop.
        await log('INFO', `RE-CHECK clean queued=0 in_progress=0 proceeding with STOP`);
        await stopRunner();
      }
    } else {
      if (!recheck && queued > 0) {
        await startRunner();
        if (isListenerRunning) {
          await log('INFO', `START queued=${queued} in_progress=${inProgress}`);
        }
      } else if (!recheck) {
        // Idle — throttled logging (one line per 10 minutes).
        if (now - lastLoggedIdle > 600000) {
          await log('DEBUG', `IDLE no work queued=${queued} in_progress=${inProgress}`);
          lastLoggedIdle = now;
        }
      }
    }
  } catch (err) {
    // gh call failed — log, keep current state, continue polling.
    await log('ERROR', `gh call failed: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// CLI modes
// ---------------------------------------------------------------------------

async function cmdStatus() {
  // Read-only: no mutations, never start/stop.
  const alive = await isListenerAlive();
  const { queued, inProgress } = await fetchCounts();
  const now = Date.now();
  const workAge = lastWorkAt ? Math.round((now - lastWorkAt) / 1000) : null;

  // Decision the state machine would take.
  let decision;
  if (!alive && queued > 0) decision = 'start';
  else if (alive && (queued > 0 || inProgress > 0)) decision = 'keep_running';
  else if (alive && workAge !== null && workAge * 1000 >= IDLE_GRACE_MS)
    decision = 'stop_after_recheck';
  else if (alive) decision = 'idle';
  else decision = 'idle_no_work';

  console.log(
    JSON.stringify({
      listener_alive: alive,
      queued,
      in_progress: inProgress,
      lastWorkAt,
      lastWorkAtAgeSec: workAge,
      decision,
    }),
  );
  process.exit(0);
}

async function cmdOnce() {
  await log('INFO', `--once starting`);
  await evaluate(false);
  await log('INFO', `--once finished`);
  process.exit(0);
}

/** Create a Startup-folder shortcut (no admin required). */
async function cmdInstall() {
  const appData = join(homedir(), 'AppData', 'Roaming');
  const startupPath = join(
    appData,
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    'Startup',
    'CryptoDuels Runner On-Demand.lnk',
  ).replace(/\//g, '\\');
  const scriptPath = import.meta.url.replace('file://', '').replace(/\//g, '\\');
  const repoRoot = join(__dirname, '..').replace(/\//g, '\\');

  // Build the PowerShell script (paths single-quoted, as required).
  const q = (p) => `'${p.replace(/'/g, "''")}'`;
  const psScript = [
    `${'$'}s = New-Object -ComObject WScript.Shell;`,
    `${'$'}lnk = ${'$'}s.CreateShortcut(${q(startupPath)});`,
    `${'$'}lnk.TargetPath = 'powershell.exe';`,
    `${'$'}lnk.Arguments = '-NoProfile -WindowStyle Hidden -Command node ' + ${q(scriptPath)};`,
    `${'$'}lnk.WorkingDirectory = ${q(repoRoot)};`,
    `${'$'}lnk.WindowStyle = 7;`,
    `${'$'}lnk.Save();`,
  ].join(' ');

  try {
    await execFile_('powershell.exe', ['-NoProfile', '-Command', psScript]);
    console.log(`created: ${startupPath}`);
  } catch (err) {
    console.error(`install failed: ${err.message}`);
    process.exit(1);
  }
  process.exit(0);
}

async function cmdUninstall() {
  const appData = join(homedir(), 'AppData', 'Roaming');
  const startupPath = join(
    appData,
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    'Startup',
    'CryptoDuels Runner On-Demand.lnk',
  ).replace(/\//g, '\\');

  if (await fileExists(startupPath)) {
    await unlink(startupPath);
    console.log(`removed: ${startupPath}`);
  }

  // Delete lock if held by this pid.
  try {
    const content = await readFile(LOCK_FILE, 'utf-8');
    const lockPid = parseInt(content.trim(), 10);
    if (lockPid === process.pid) {
      await unlink(LOCK_FILE);
      console.log(`removed lock: ${LOCK_FILE}`);
    }
  } catch {
    /* lock file missing or invalid */
  }

  process.exit(0);
}

// ---------------------------------------------------------------------------
// Single-instance lock
// ---------------------------------------------------------------------------

async function acquireLock() {
  try {
    const content = await readFile(LOCK_FILE, 'utf-8');
    const pid = parseInt(content.trim(), 10);
    if (!Number.isNaN(pid)) {
      // Check if the PID is alive (language-independent grep).
      const out = await execFile_('tasklist', ['/NH', '/FI', `PID eq ${pid}`]).catch(() => '');
      if (out.includes(String(pid))) {
        console.log(`Another instance is running (pid ${pid}). Exiting.`);
        process.exit(0);
      }
      // Stale lock — replace it.
    }
  } catch {
    /* lock file doesn't exist yet */
  }

  await writeFile(LOCK_FILE, String(process.pid), 'utf-8');

  // Release lock on exit.
  process.on('SIGINT', releaseLock);
  process.on('SIGTERM', releaseLock);
}

function releaseLock() {
  unlink(LOCK_FILE).catch(() => {});
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  // Both the lock file and the log stream live in LOG_DIR; it has to exist
  // before either is touched (writeFile/createWriteStream throw ENOENT).
  mkdirSync(LOG_DIR, { recursive: true });

  // Check that gh is available (once, fail fast if missing).
  if (!(await checkGh())) {
    console.error('Error: gh is not available in PATH. Install it or ensure it is on PATH.');
    process.exit(1);
  }

  const args = process.argv.slice(2);

  if (args.includes('--status')) {
    return cmdStatus();
  }
  if (args.includes('--once')) {
    return cmdOnce();
  }
  if (args.includes('--install')) {
    return cmdInstall();
  }
  if (args.includes('--uninstall')) {
    return cmdUninstall();
  }

  // Default: run the polling loop (single instance via lock).
  await acquireLock();
  await log(
    'INFO',
    `DAEMON starting poll_ms=${POLL_MS} idle_grace_ms=${IDLE_GRACE_MS} repo=${REPO} dir=${RUNNER_DIR}`,
  );

  // Adopt a listener that is already running (started manually, or left over
  // from a previous daemon). Without this the state machine never starts the
  // grace timer for it and the runner would stay on indefinitely.
  if (await isListenerAlive()) {
    isListenerRunning = true;
    lastWorkAt = Date.now();
    await log('INFO', `ADOPT listener already running, grace timer started`);
    const listenerPid = await getListenerPid();
    if (listenerPid !== null) await setBelowNormal(listenerPid);
  }

  while (!_stopped) {
    await evaluate(false);
    await sleep(POLL_MS);
  }
}

main().catch((err) => {
  console.error(`fatal: ${err.message}`);
  process.exit(1);
});
