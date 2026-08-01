import type { HookConfig, HookInput, HookResult } from '../types';

const DEFAULT_TIMEOUT = 2000;

function timeout(ms: number): Promise<HookResult> {
  return new Promise((resolve) =>
    setTimeout(() => resolve({ action: 'allow' as const }), ms),
  );
}

/** Write structured JSON log. Filter callback receives the entry before serialisation;
 *  return false to skip logging (noise reduction for fast allows with no message). */
function logJson(
  entry: Record<string, unknown>,
  filter?: (entry: Record<string, unknown>) => boolean,
): void {
  if (filter && !filter(entry)) return;
  console.error(JSON.stringify(entry));
}

/**
 * Execute hooks in sequence.
 * Returns the first `deny` result (short-circuits), or `undefined` if all pass.
 * - Security guard exception → deny (fail-closed, short-circuits remaining hooks)
 * - Non-security guard exception → allow (fail-safe, continues to next hook)
 * - Timeout → allow (default 2000ms, configurable per hook)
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
        timeout(config.timeout ?? DEFAULT_TIMEOUT),
      ]);
      const duration = Date.now() - start;
      logJson(
        { hook: config.name, action: result.action, duration, ...(result.message && { message: result.message }) },
        (e) => {
          // Filter is internal; duration is always a number (assigned above).
          // Fallback to false (log anyway) if somehow not set.
          const d = typeof e.duration === 'number' ? e.duration : Infinity;
          return !(d < 10 && e.action === 'allow' && !e.message);
        },
      );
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