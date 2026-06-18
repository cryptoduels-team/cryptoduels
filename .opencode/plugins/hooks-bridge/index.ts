// OpenCode plugin — hooks system.
// Uses tool.execute.before/after to run security, quality, and convention hooks.
// @opencode-ai/plugin types provided by OpenCode runtime (not a project dependency).

import { runHooks } from './lib/hook-runner';
import {
  preEditHooks,
  postEditHooks,
  preBashHooks,
  preGitCommitHooks,
  preNpmHooks,
} from './lib/registry';
import type { HookConfig, HookInput, ToolType } from './types';

// Re-export registerHook for Phase 2+ hook modules
export { registerHook } from './lib/registry';

function buildInput(
  tool: ToolType,
  args: Record<string, unknown>,
): HookInput {
  return {
    tool,
    filePath: (args.filePath as string) ?? undefined,
    content: (args.content as string) ?? (args.patchText as string) ?? undefined,
    command: (args.command as string) ?? undefined,
    oldContent: (args.oldString as string) ?? undefined,
  };
}

function detectBashCategory(command: string): 'pre-bash' | 'pre-commit' | 'pre-npm' {
  if (/^git commit/.test(command)) return 'pre-commit';
  if (/^(npm|yarn) /.test(command)) return 'pre-npm';
  return 'pre-bash';
}

async function handleBefore(tool: ToolType, args: Record<string, unknown>): Promise<void> {
  if (tool === 'edit' || tool === 'write') {
    const hooks = preEditHooks;
    if (hooks.length === 0) return;
    const denyResult = await runHooks(hooks, buildInput(tool, args));
    if (denyResult) {
      throw new Error(`Hook denied: ${denyResult.message ?? 'blocked'}`);
    }
  }

  if (tool === 'bash') {
    const command = (args.command as string) ?? '';
    const category = detectBashCategory(command);
    let hooks: HookConfig[];
    switch (category) {
      case 'pre-commit': hooks = preGitCommitHooks; break;
      case 'pre-npm': hooks = preNpmHooks; break;
      default: hooks = preBashHooks; break;
    }
    if (hooks.length === 0) return;
    const denyResult = await runHooks(hooks, buildInput(tool, args));
    if (denyResult) {
      throw new Error(`Hook denied: ${denyResult.message ?? 'blocked'}`);
    }
  }
}

async function handleAfter(tool: ToolType): Promise<void> {
  if (tool === 'edit' || tool === 'write') {
    if (postEditHooks.length === 0) return;
    await runHooks(postEditHooks, buildInput(tool, {}));
  }
}

// Plugin entry — OpenCode calls this on load.
// The function is async and receives context from the host.
export const plugin = async () => ({
  'tool.execute.before': async (
    input: { tool: string },
    output: { args: Record<string, unknown> },
  ) => {
    await handleBefore(input.tool as ToolType, output.args);
  },

  'tool.execute.after': async (
    input: { tool: string },
  ) => {
    await handleAfter(input.tool as ToolType);
  },
});

export default plugin;