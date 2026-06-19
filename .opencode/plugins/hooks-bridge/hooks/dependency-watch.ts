import { registerHook } from '../lib/registry';
import type { HookConfig, HookInput, HookResult } from '../types';

function check(input: HookInput): HookResult {
  if (!input.filePath?.endsWith('package.json')) {
    return { action: 'allow' };
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(input.content ?? '{}');
  } catch {
    // Invalid JSON — fail-safe allow
    return { action: 'allow' };
  }

  const allDeps: string[] = [];
  const deps = parsed.dependencies as Record<string, string> | undefined;
  const devDeps = parsed.devDependencies as Record<string, string> | undefined;

  if (deps) allDeps.push(...Object.keys(deps));
  if (devDeps) allDeps.push(...Object.keys(devDeps));

  const total = allDeps.length;
  const sample = allDeps.slice(0, 5);
  const samplePart = sample.length > 0 ? ` Sample: ${sample.join(', ')}.` : '';

  return {
    action: 'allow',
    message: `DEPENDENCY WATCH: ${total} deps.${samplePart} Review for supply chain risk.`,
  };
}

export const dependencyWatchHook: HookConfig = {
  name: 'dependency-watch',
  events: ['post-edit'],
  hook: check,
};

registerHook(dependencyWatchHook);
