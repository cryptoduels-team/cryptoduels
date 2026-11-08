/**
 * Redis contract guard — the enforcing half of `docs/product/REDIS-KEYSPACE.md`.
 *
 * The keyspace checker (`scripts/check-redis-keyspace.mjs`) verifies the names of the
 * families at build time. This verifies the *instance* at boot: the version and the
 * durability setting the document promises, measured against the server that actually
 * answered.
 *
 * Why it exists: the provisioned instance was documented as running >= 8.10.2 with
 * automatic updates, and it was running 8.2 with none. Nothing noticed for months
 * because nothing was measuring. A rule that only lives in prose rots; this turns the
 * rotted claim into a failed boot.
 *
 * Scope is deliberately narrow: the two facts whose absence caused a real problem, and
 * whose presence is unambiguous. `maxmemory` is NOT checked — it needs the container's
 * memory limit, which this process cannot see, and a wrong threshold is worse than none.
 */

/** Version floor. Below this, the 8.10.x security release is missing. */
export const MIN_REDIS_VERSION = '8.10.0';

export interface RedisContractViolation {
  readonly code: 'version_too_old' | 'version_unreadable' | 'aof_disabled';
  readonly message: string;
}

/**
 * Reads the version out of an `INFO server` reply.
 * Returns null when the field is absent: an unreadable version is a violation, never a
 * pass — "I could not verify it" and "it is fine" are different answers.
 */
export function parseRedisVersion(infoServer: string): string | null {
  const match = /^redis_version:([0-9]+\.[0-9]+\.[0-9]+)\s*$/m.exec(infoServer);
  return match?.[1] ?? null;
}

/** Numeric comparison of dotted versions. Returns <0, 0 or >0. */
export function compareVersions(left: string, right: string): number {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const delta = (a[index] ?? 0) - (b[index] ?? 0);
    if (delta !== 0) return delta;
  }
  return 0;
}

/**
 * Applies the contract to what the server reported.
 *
 * `appendonly` arrives from `CONFIG GET appendonly`, which answers with a bare `yes`/`no`.
 */
export function checkRedisContract(input: {
  readonly infoServer: string;
  readonly appendonly: string;
}): RedisContractViolation[] {
  const violations: RedisContractViolation[] = [];
  const version = parseRedisVersion(input.infoServer);

  if (version === null) {
    violations.push({
      code: 'version_unreadable',
      message: `INFO server carried no redis_version; cannot verify the >= ${MIN_REDIS_VERSION} floor`,
    });
  } else if (compareVersions(version, MIN_REDIS_VERSION) < 0) {
    violations.push({
      code: 'version_too_old',
      message: `redis ${version} is below the ${MIN_REDIS_VERSION} floor (8.10.x security release). Bump the service image tag.`,
    });
  }

  if (input.appendonly.trim().toLowerCase() !== 'yes') {
    violations.push({
      code: 'aof_disabled',
      message: `appendonly is "${input.appendonly}", so an abrupt restart loses up to the RDB snapshot interval. Start redis-server with --appendonly yes.`,
    });
  }

  return violations;
}

/** The narrow slice of the client this probe needs, so a fake can stand at the border. */
export interface RedisProbeClient {
  call(command: string, ...args: string[]): Promise<unknown>;
}

/**
 * Reads the two facts the contract needs from a live server.
 *
 * `CONFIG GET` answers with a flat `[key, value]` reply in RESP2 and with a map in
 * RESP3, so both shapes are handled. The worker runs RESP2 today; handling the other
 * shape costs two lines and avoids a silent `undefined` the day that changes.
 */
export async function readRedisContractFacts(client: RedisProbeClient): Promise<{
  infoServer: string;
  appendonly: string;
}> {
  const info = await client.call('INFO', 'server');
  const config = await client.call('CONFIG', 'GET', 'appendonly');
  const appendonly =
    Array.isArray(config) && config.length >= 2
      ? String(config[1])
      : typeof config === 'object' && config !== null
        ? String((config as Record<string, unknown>).appendonly ?? '')
        : '';
  return { infoServer: typeof info === 'string' ? info : '', appendonly };
}
