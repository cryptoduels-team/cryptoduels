#!/usr/bin/env node
/**
 * Local Redis for the wire tier — one command, no Windows service.
 *
 * The wire tier (`pnpm --filter worker test:integration`) needs a real Redis on
 * this machine. Docker is not used here, and the production instance on Railway
 * is not reachable from a laptop (it lives behind a private `*.railway.internal`
 * name) nor disposable enough to flush at will. Memurai is a Windows-native
 * Redis 8.2 build, so the protocol is real and the instance is ours.
 *
 * Started on demand on purpose: no resident process between test runs, and the
 * Developer Edition's 10-day uptime cap never becomes a surprise.
 *
 *   node scripts/dev/redis-local.mjs start    # start and wait until it answers
 *   node scripts/dev/redis-local.mjs status   # ping + version
 *   node scripts/dev/redis-local.mjs stop     # shutdown, no save
 *
 * Env: MEMURAI_HOME (default Y:\DEV\Memurai), REDIS_PORT (default 6379).
 */
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';

const HOME = process.env.MEMURAI_HOME ?? 'Y:\\DEV\\Memurai';
const PORT = process.env.REDIS_PORT ?? '6379';
const EXE = path.join(HOME, 'memurai.exe');
const CLI = path.join(HOME, 'memurai-cli.exe');
// The config is versioned in the repo: the instance is reproducible on a fresh
// machine instead of depending on a file somebody edited by hand last year.
const CONF = path.join(import.meta.dirname, 'memurai-local.conf');
const URL = `redis://127.0.0.1:${PORT}`;

const unsupported = () => {
  console.error('[redis-local] this script targets the Windows Memurai install;');
  console.error('[redis-local] on CI the wire tier uses the redis service container instead.');
  process.exit(2);
};

const cli = (args) => spawnSync(CLI, ['-p', PORT, ...args], { encoding: 'utf8', timeout: 5000 });

const ping = () => {
  const r = cli(['ping']);
  return r.status === 0 && /PONG/i.test(r.stdout ?? '');
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function start() {
  if (ping()) {
    console.log(`[redis-local] already answering at ${URL}`);
    return;
  }
  const child = spawn(EXE, [CONF], { detached: true, stdio: 'ignore' });
  child.unref();

  // Wait for the server to accept commands instead of assuming a startup time.
  for (let attempt = 0; attempt < 40; attempt++) {
    await sleep(250);
    if (ping()) {
      console.log(`[redis-local] started at ${URL} (pid ${child.pid})`);
      return;
    }
  }
  console.error(
    `[redis-local] no answer after 10s — check ${path.join(HOME, 'memurai-local.log')}`,
  );
  process.exit(1);
}

function status() {
  if (!ping()) {
    console.log(`[redis-local] not running (${URL})`);
    process.exit(1);
  }
  const info = cli(['info', 'server']);
  const line = (name) => (info.stdout ?? '').match(new RegExp(`^${name}:(.*)$`, 'm'))?.[1]?.trim();
  console.log(`[redis-local] running at ${URL}`);
  console.log(
    `[redis-local] memurai ${line('memurai_version') ?? '?'} / redis API ${line('redis_version') ?? '?'}`,
  );
  console.log(
    '[redis-local] note: CI runs redis:8.8-alpine; wire tests must use commands present in 8.2',
  );
}

function stop() {
  if (!ping()) {
    console.log(`[redis-local] already stopped (${URL})`);
    return;
  }
  const r = cli(['shutdown', 'nosave']);
  if (r.status !== 0 && ping()) {
    console.error(`[redis-local] shutdown failed: ${r.stderr?.trim() ?? 'unknown error'}`);
    process.exit(1);
  }
  console.log(`[redis-local] stopped (${URL})`);
}

if (process.platform !== 'win32') unsupported();

const command = process.argv[2] ?? 'status';
const actions = { start, status, stop };
const action = actions[command];
if (!action) {
  console.error(`[redis-local] unknown command "${command}" — use start | status | stop`);
  process.exit(2);
}
await action();
