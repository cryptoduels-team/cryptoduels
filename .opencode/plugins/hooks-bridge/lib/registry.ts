import type { HookConfig } from '../types';

/** Registry of all registered hooks, separated by event type. */
export const preEditHooks: HookConfig[] = [];
export const postEditHooks: HookConfig[] = [];
export const preBashHooks: HookConfig[] = [];
export const postBashHooks: HookConfig[] = [];
export const preGitCommitHooks: HookConfig[] = [];
export const preNpmHooks: HookConfig[] = [];

/**
 * Register a hook at module load time.
 * Hook modules call this at the top level to register themselves.
 */
export function registerHook(config: HookConfig): void {
  for (const event of config.events) {
    switch (event) {
      case 'pre-edit': preEditHooks.push(config); break;
      case 'post-edit': postEditHooks.push(config); break;
      case 'pre-bash': preBashHooks.push(config); break;
      case 'post-bash': postBashHooks.push(config); break;
      case 'pre-commit': preGitCommitHooks.push(config); break;
      case 'pre-npm': preNpmHooks.push(config); break;
    }
  }
}