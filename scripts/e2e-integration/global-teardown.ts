/**
 * Playwright globalTeardown for F2-P0 integration tests.
 *
 * Reads child PIDs from /tmp/cryptoduels-e2e-integration.pids and SIGTERMs
 * each with a 5s grace, then SIGKILL fallback. Deletes the PID file and
 * `.env.integration`.
 */

import { existsSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { killGracefully, PID_FILE, readPids } from './lib/spawn-helpers';

/* biome-ignore-all lint/suspicious/noConsole: teardown trace */

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export default async function globalTeardown(): Promise<void> {
  console.log('[globalTeardown] cleaning up F2-P0 stack');
  const pids = readPids();
  console.log(`[globalTeardown] killing ${pids.length} children`);
  await Promise.all(pids.map(({ pid }) => killGracefully(pid, 5000)));

  if (existsSync(PID_FILE)) unlinkSync(PID_FILE);
  const envPath = join(REPO_ROOT, '.env.integration');
  if (existsSync(envPath)) unlinkSync(envPath);
  const envSaigonPath = join(REPO_ROOT, '.env.integration.saigon');
  if (existsSync(envSaigonPath)) unlinkSync(envSaigonPath);
  console.log('[globalTeardown] done');
}
