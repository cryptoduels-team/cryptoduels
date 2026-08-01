import type { HookConfig, HookInput, HookResult } from '../types';

const DEFAULT_TIMEOUT = 2000;

function timeout(ms: number): Promise<HookResult> {
  return new Promise((resolve) =>
    setTimeout(() => resolve({ action: 'allow' as const }), ms),
  );
}

function logExecution(name: string, result: HookResult, duration: number): void {
  const entry: Record<string, unknown> = {
    hook: name,
    action: result.action,
    duration,
  };
  if (result.message) entry.message = result.message;
  // Fast allow without a message → skip log (noise reduction).
  // Allows with a message always log — otherwise the message is silently lost.
  if (duration < 10 && result.action === 'allow' && !result.message) return;
  console.error(JSON.stringify(entry));
}

function logError(name: string, err: unknown): void {
  console.error(JSON.stringify({
    hook: name,
    action: 'allow',
    error: err instanceof Error ? err.message : String(err),
  }));
}

/**
 * Execute hooks in sequence.
 * Returns the first `deny` result (short-circuits), or `undefined` if all pass.
 * - Exception → allow (fail-safe, never blocks the editor)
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
      logExecution(config.name, result, duration);
      if (result.action === 'deny') return result;
    } catch (err) {
      logError(config.name, err);
    }
  }
  return undefined;
}
