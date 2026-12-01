/**
 * Environment context — single-read once, frozen.
 *
 * Provides deployment metadata (version, commit, region, instance) that
 * every structured log event must carry per logging-best-practices (§4).
 *
 * Lazy singleton: reads once, caches, freezes. Browser-safe by design:
 * no `node:*` imports (bundlers cannot resolve them for the client), so
 * all values come from environment variables with graceful fallbacks.
 */

interface EnvContext {
  readonly version: string;
  readonly commit: string;
  readonly region: string;
  readonly instance: string;
}

function env(name: string): string | undefined {
  if (typeof process === 'undefined' || typeof process.env !== 'object') return undefined;
  const value = process.env[name];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function readVersion(): string {
  // Worker tier: APP_VERSION is the explicit deploy-time override and wins;
  // npm/pnpm export npm_package_version when running package scripts.
  // Client tier: Next inlines NEXT_PUBLIC_APP_VERSION at build time
  // (apps/web/next.config.mjs env block) — server envs never reach the
  // browser bundle, so without the NEXT_PUBLIC_ variant every client log
  // carried version=unknown.
  return (
    env('APP_VERSION') ?? env('npm_package_version') ?? env('NEXT_PUBLIC_APP_VERSION') ?? 'unknown'
  );
}

let _ctx: EnvContext | undefined;

export function getEnvContext(): EnvContext {
  if (_ctx !== undefined) return _ctx;

  const ctx: EnvContext = Object.freeze({
    version: readVersion(),
    // Same tier split for the commit: NEXT_PUBLIC_GIT_SHA is inlined by
    // next.config (VERCEL_GIT_COMMIT_SHA on Vercel, git rev-parse locally);
    // the worker keeps GIT_SHA / RAILWAY_GIT_COMMIT_SHA.
    commit:
      env('GIT_SHA') ?? env('RAILWAY_GIT_COMMIT_SHA') ?? env('NEXT_PUBLIC_GIT_SHA') ?? 'unknown',
    region: env('RAILWAY_REGION') ?? 'local',
    instance: env('RAILWAY_SERVICE_NAME') ?? env('HOSTNAME') ?? 'local',
  });
  _ctx = ctx;
  return ctx;
}
