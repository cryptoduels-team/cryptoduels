// OpenCode plugin — hooks system.
// Uses tool.execute.before/after to run security, quality, and convention hooks.
// @opencode-ai/plugin types provided by OpenCode runtime (not a project dependency).

import { runHooks, runHooksAll } from './lib/hook-runner';
import {
  preEditHooks,
  postEditHooks,
  preBashHooks,
  postBashHooks,
  preGitCommitHooks,
  preNpmHooks,
} from './lib/registry';
import type { HookConfig, HookInput, HookResult, PluginClient, ToolType } from './types';

// Load all hooks so their registerHook() calls fire at module load time
import './hooks/secrets-guard';
import './hooks/destructive-command-guard';
import './hooks/git-conventions-guard';
import './hooks/code-hygiene';
import './hooks/solidity-guard';
import './hooks/design-tokens';
import './hooks/format-on-save';
import './hooks/commit-quality';
import './hooks/solidity-compile-check';
import './hooks/output-secrets-scanner';
import './hooks/auto-test-runner';
import './hooks/dependency-watch';
import './hooks/evidence-guard';
import './hooks/file-guard';
import './hooks/shared-types-change';

// Re-export registerHook for hook modules
export { registerHook } from './lib/registry';

// Exported for routing tests
export function _detectBashCategory(
  command: string,
): 'pre-bash' | 'pre-commit' | 'pre-npm' {
  return detectBashCategory(command);
}

// First path marker inside an apply_patch payload ("*** Update File: src/a.ts").
const PATCH_PATH_RE = /^\*{3}\s+(?:Add File|Update File|Delete File|Move to):\s*(.+)$/m;

function extractPatchPath(patchText: string): string | undefined {
  const raw = PATCH_PATH_RE.exec(patchText)?.[1].trim();
  if (!raw) return undefined;
  // Defense in depth: only repository-relative paths without traversal are
  // usable as hook targets. Anything else (absolute, UNC, parent escape) is
  // ignored so hooks fall back to content-only scanning.
  if (/^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(raw) || raw.split(/[\\/]/).includes('..')) {
    return undefined;
  }
  return raw;
}

/**
 * Map raw OpenCode tool args to HookInput.
 * Tool arg shapes (docs.opencode.ai/docs/tools):
 * - edit:        { filePath, oldString, newString }
 * - write:       { filePath, content }
 * - apply_patch: { patchText } — paths live in marker lines
 * - bash:        { command }
 */
export function _buildInput(
  tool: ToolType,
  args: Record<string, unknown>,
): HookInput {
  const patchText = (args.patchText as string) ?? undefined;
  return {
    tool,
    filePath:
      (args.filePath as string) ??
      (patchText ? extractPatchPath(patchText) : undefined),
    content:
      (args.newString as string) ??
      (args.content as string) ??
      patchText,
    command: (args.command as string) ?? undefined,
    oldContent: (args.oldString as string) ?? undefined,
  };
}

function detectBashCategory(command: string): 'pre-bash' | 'pre-commit' | 'pre-npm' {
  if (/^git commit/.test(command)) return 'pre-commit';
  if (/^(npm|yarn) /.test(command)) return 'pre-npm';
  return 'pre-bash';
}

const FILE_TOOLS: readonly ToolType[] = ['edit', 'write', 'apply_patch'];

export async function _handleBefore(tool: ToolType, args: Record<string, unknown>): Promise<void> {
  if (FILE_TOOLS.includes(tool)) {
    const hooks = preEditHooks;
    if (hooks.length === 0) return;
    const denyResult = await runHooks(hooks, _buildInput(tool, args));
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
    const denyResult = await runHooks(hooks, _buildInput(tool, args));
    if (denyResult) {
      throw new Error(`Hook denied: ${denyResult.message ?? 'blocked'}`);
    }
  }
}

/** Best-effort delivery of post-event signals through the OpenCode SDK. */
const SIGNAL_DELIVERY_TIMEOUT_MS = 2000;

async function deliverSignals(
  client: PluginClient | undefined,
  denied: HookResult | undefined,
  warns: HookResult[],
): Promise<void> {
  if (!client || (!denied && warns.length === 0)) return;
  const signals: { level: string; message: string }[] = warns.map((w) => ({
    level: 'warn',
    message: w.message ?? '',
  }));
  if (denied) {
    signals.push({ level: 'error', message: denied.message ?? 'hook denied' });
  }
  for (const signal of signals) {
    if (!signal.message) continue;
    try {
      await Promise.race([
        client.app.log({
          body: { service: 'hooks-bridge', level: signal.level, message: signal.message },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error('signal delivery timeout')),
            SIGNAL_DELIVERY_TIMEOUT_MS,
          ),
        ),
      ]);
    } catch {
      // Delivery is best-effort; runHooksAll already logged to stderr.
    }
  }
}

export async function _handleAfter(
  tool: ToolType,
  args: Record<string, unknown> = {},
  client?: PluginClient,
): Promise<void> {
  if (FILE_TOOLS.includes(tool)) {
    if (postEditHooks.length === 0) return;
    const warns: HookResult[] = [];
    const denied = await runHooksAll(postEditHooks, _buildInput(tool, args), warns);
    await deliverSignals(client, denied, warns);
  }

  if (tool === 'bash') {
    if (postBashHooks.length === 0) return;
    const commandOutput = (args.stdout as string) ?? (args.output as string) ?? undefined;
    const warns: HookResult[] = [];
    const denied = await runHooksAll(
      postBashHooks,
      { ..._buildInput(tool, args), commandOutput },
      warns,
    );
    await deliverSignals(client, denied, warns);
  }
}

// Plugin entry — OpenCode calls this on load.
// The function is async and receives context from the host.
export const plugin = async ({
  client,
}: { client?: PluginClient } = {}) => ({
  'tool.execute.before': async (
    input: { tool: string },
    output: { args: Record<string, unknown> },
  ) => {
    await _handleBefore(input.tool as ToolType, output.args);
  },

  'tool.execute.after': async (
    input: { tool: string },
    output: { args: Record<string, unknown> },
  ) => {
    await _handleAfter(input.tool as ToolType, output.args, client);
  },
});

export default plugin;