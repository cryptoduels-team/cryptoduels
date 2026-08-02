import type { HookConfig, HookInput, HookResult } from '../types';

const DEFAULT_TIMEOUT = 2000;

function timeout(ms: number, security: boolean): Promise<HookResult> {
  return new Promise((resolve) =>
    setTimeout(
      () =>
        resolve(
          security
            ? { action: 'deny' as const, message: `hook timed out after ${ms}ms (fail-closed)` }
            : { action: 'allow' as const },
        ),
      ms,
    ),
  );
}

/** Whether a hook execution entry is worth logging. Skips fast allows with no message (noise reduction). */
function shouldLog(entry: Record<string, unknown>): boolean {
  const duration = typeof entry.duration === 'number' ? entry.duration : Infinity;
  return !(duration < 10 && entry.action === 'allow' && !entry.message);
}

/** Write a structured JSON log line. */
function logJson(entry: Record<string, unknown>): void {
  if (!shouldLog(entry)) return;
  console.error(JSON.stringify(entry));
}

/**
 * Execute hooks in sequence.
 * Returns the first `deny` result (short-circuits), or `undefined` if all pass.
 * - Security guard exception → deny (fail-closed, short-circuits remaining hooks)
 * - Non-security guard exception → allow (fail-safe, continues to next hook)
 * - Timeout → deny for security guards (fail-closed); allow otherwise (default 2000ms, configurable per hook)
 * - Warn → continues to next hook
 */
export async function runHooks(
  hooks: HookConfig[],
  input: HookInput,
): Promise<HookResult | undefined> {
  for (const config of hooks) {
    const start = Date.now();
    try {
      const result = await Promise.race([
        Promise.resolve(config.hook(input)),
        timeout(config.timeout ?? DEFAULT_TIMEOUT, Boolean(config.isSecurityGuard)),
      ]);
      const duration = Date.now() - start;
      logJson({
        hook: config.name,
        action: result.action,
        duration,
        ...(result.message && { message: result.message }),
      });
      if (result.action === 'deny') return result;
    } catch (err) {
      if (config.isSecurityGuard) {
        console.error(JSON.stringify({
          hook: config.name,
          action: 'deny' as const,
          error: err instanceof Error ? err.message : String(err),
          timestamp: new Date().toISOString(),
        }));
        return { action: 'deny' as const };
      }
      logJson({
        hook: config.name,
        action: 'allow' as const,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return undefined;
}