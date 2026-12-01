/**
 * env-context tests — deployment metadata singleton used by structured
 * loggers (apps/worker/src/logger.ts, apps/web/src/ws/lib/ws-log.ts).
 *
 * The module caches `_ctx` on first read, so each case resets the module
 * registry and re-imports it under a fresh environment.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

describe('env-context — getEnvContext', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('EV.1 — reads version from npm_package_version', async () => {
    vi.stubEnv('npm_package_version', '1.2.3');
    const { getEnvContext } = await import('./env-context');
    expect(getEnvContext().version).toBe('1.2.3');
  });

  it('EV.2 — APP_VERSION overrides npm_package_version', async () => {
    vi.stubEnv('npm_package_version', '1.2.3');
    vi.stubEnv('APP_VERSION', '9.9.9');
    const { getEnvContext } = await import('./env-context');
    expect(getEnvContext().version).toBe('9.9.9');
  });

  it('EV.3 — version falls back to "unknown" when unset', async () => {
    vi.stubEnv('npm_package_version', '');
    delete process.env.APP_VERSION;
    const { getEnvContext } = await import('./env-context');
    expect(getEnvContext().version).toBe('unknown');
  });

  it('EV.4 — commit prefers GIT_SHA over RAILWAY_GIT_COMMIT_SHA', async () => {
    vi.stubEnv('GIT_SHA', 'abc1234');
    vi.stubEnv('RAILWAY_GIT_COMMIT_SHA', 'def5678');
    const { getEnvContext } = await import('./env-context');
    expect(getEnvContext().commit).toBe('abc1234');
  });

  it('EV.5 — commit falls back to RAILWAY_GIT_COMMIT_SHA', async () => {
    delete process.env.GIT_SHA;
    vi.stubEnv('RAILWAY_GIT_COMMIT_SHA', 'def5678');
    const { getEnvContext } = await import('./env-context');
    expect(getEnvContext().commit).toBe('def5678');
  });

  it('EV.6 — region falls back to "local" outside Railway', async () => {
    delete process.env.RAILWAY_REGION;
    const { getEnvContext } = await import('./env-context');
    expect(getEnvContext().region).toBe('local');
  });

  it('EV.7 — instance prefers RAILWAY_SERVICE_NAME over HOSTNAME', async () => {
    vi.stubEnv('RAILWAY_SERVICE_NAME', 'worker-1');
    vi.stubEnv('HOSTNAME', 'other');
    const { getEnvContext } = await import('./env-context');
    expect(getEnvContext().instance).toBe('worker-1');
  });

  it('EV.8 — result is frozen', async () => {
    const { getEnvContext } = await import('./env-context');
    expect(Object.isFrozen(getEnvContext())).toBe(true);
  });

  it('EV.9 — singleton: repeated calls return the identical object', async () => {
    const { getEnvContext } = await import('./env-context');
    const first = getEnvContext();
    vi.stubEnv('GIT_SHA', 'changed-after-first-read');
    expect(getEnvContext()).toBe(first);
    expect(getEnvContext().commit).not.toBe('changed-after-first-read');
  });

  it('EV.10 — empty-string env values are treated as unset', async () => {
    vi.stubEnv('GIT_SHA', '');
    vi.stubEnv('RAILWAY_GIT_COMMIT_SHA', '');
    const { getEnvContext } = await import('./env-context');
    expect(getEnvContext().commit).toBe('unknown');
  });

  it('EV.11 — falls back gracefully when process is unavailable (browser)', async () => {
    vi.stubGlobal('process', undefined);
    const { getEnvContext } = await import('./env-context');
    const ctx = getEnvContext();
    expect(ctx.version).toBe('unknown');
    expect(ctx.commit).toBe('unknown');
    expect(ctx.region).toBe('local');
    expect(ctx.instance).toBe('local');
    vi.unstubAllGlobals();
  });

  it('EV.12 — client tier: NEXT_PUBLIC_APP_VERSION/NEXT_PUBLIC_GIT_SHA fill version/commit when server envs are absent', async () => {
    // The browser bundle cannot see server envs (APP_VERSION/GIT_SHA are not
    // inlined by Next); without the NEXT_PUBLIC_ tier every client log carried
    // version=unknown commit=unknown (director console, 2026-12-01). The
    // inlining happens in apps/web/next.config.mjs env block.
    delete process.env.APP_VERSION;
    delete process.env.GIT_SHA;
    // vi.stubEnv('' ) instead of delete: the noUndeclaredEnvVars gate tracks
    // direct process.env.X access against turbo.json, and RAILWAY_GIT_COMMIT_SHA
    // is worker-tier (read via env() in production, never direct).
    vi.stubEnv('RAILWAY_GIT_COMMIT_SHA', '');
    vi.stubEnv('npm_package_version', '');
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '2026.12.0');
    vi.stubEnv('NEXT_PUBLIC_GIT_SHA', '3e3043a3e');
    const { getEnvContext } = await import('./env-context');
    const ctx = getEnvContext();
    expect(ctx.version).toBe('2026.12.0');
    expect(ctx.commit).toBe('3e3043a3e');
  });

  it('EV.13 — worker envs keep priority over the NEXT_PUBLIC_ client tier', async () => {
    vi.stubEnv('APP_VERSION', 'worker-override');
    vi.stubEnv('GIT_SHA', 'worker-sha');
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', 'client-version');
    vi.stubEnv('NEXT_PUBLIC_GIT_SHA', 'client-sha');
    const { getEnvContext } = await import('./env-context');
    const ctx = getEnvContext();
    expect(ctx.version).toBe('worker-override');
    expect(ctx.commit).toBe('worker-sha');
  });
});
