/**
 * Who may read the operational endpoints.
 *
 * Extracted from `health/server.ts` (it was over the 400-line file budget) and
 * kept separate because it is the only security boundary on that server: the
 * probes are public and must stay public, while `/metricsz`, `/slosz` and
 * friends expose process internals and must not be.
 *
 * Policy, unchanged from the inline version it replaces: if `METRICS_TOKEN` is
 * unset the gates are OFF (nothing is served), and a bearer token is compared in
 * constant time so a wrong guess cannot be timed.
 */

import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

/** SHA-256 of a string, so the comparison runs on fixed-length inputs. */
export function hashForCompare(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Constant-time equality between two strings. */
export function constantTimeMatch(a: string, b: string): boolean {
  const bufA = hashForCompare(a);
  const bufB = hashForCompare(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * True only when `METRICS_TOKEN` is configured and the bearer matches.
 *
 * An unset token keeps the operational endpoints disabled rather than open:
 * fail-closed is the only acceptable default for a public port.
 */
export function metricsAuthorized(
  req: IncomingMessage,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const token = env.METRICS_TOKEN;
  if (!token) return false;
  const auth = req.headers.authorization ?? '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  return constantTimeMatch(bearer, token);
}

/** Uniform 404 for a gated endpoint: never reveal whether the token is unset
 * or merely wrong. */
export function respondNotFound(res: {
  writeHead: (code: number, headers: Record<string, string>) => void;
  end: (body: string) => void;
}): void {
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
}
