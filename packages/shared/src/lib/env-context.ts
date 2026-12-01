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
  // Worker tier: APP_VERSION wins, npm exports npm_package_version. Client
  // tier: Next inlines NEXT_PUBLIC_APP_VERSION at build (next.config env) —
  // server envs never reach the browser bundle.
  return (
    env('APP_VERSION') ?? env('npm_package_version') ?? env('NEXT_PUBLIC_APP_VERSION') ?? 'unknown'
  );
}

let _ctx: EnvContext | undefined;

export function getEnvContext(): EnvContext {
  if (_ctx !== undefined) return _ctx;

  const ctx: EnvContext = Object.freeze({
    version: readVersion(),
    // Same tier split: NEXT_PUBLIC_GIT_SHA is inlined by next.config
    // (VERCEL_GIT_COMMIT_SHA / git rev-parse); the worker keeps GIT_SHA.
    commit:
      env('GIT_SHA') ?? env('RAILWAY_GIT_COMMIT_SHA') ?? env('NEXT_PUBLIC_GIT_SHA') ?? 'unknown',
    region: env('RAILWAY_REGION') ?? 'local',
    instance: env('RAILWAY_SERVICE_NAME') ?? env('HOSTNAME') ?? 'local',
  });
  _ctx = ctx;
  return ctx;
}
