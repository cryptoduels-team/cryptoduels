/**
 * Claude Hooks Bridge — OpenCode plugin
 *
 * Invokes the project's `.claude/hooks/*.sh` scripts from OpenCode tool events,
 * so the same guardrails enforced in Claude Code apply in OpenCode + OMO.
 *
 * Mapping Claude Code → OpenCode events:
 *   PostToolUse(Edit|Write) → tool.execute.after (edit | write)
 *   PreToolUse(Bash)        → tool.execute.before (bash)
 *
 * Hooks receive stdin as JSON { tool_input: { file_path | command } }, mirroring
 * Claude Code's contract so the same .sh scripts run unchanged.
 *
 * Failure model:
 *   - Hook exit != 0 → blocks the tool with stderr+stdout aggregated.
 *   - Hook stdout containing parseable `systemMessage` JSON → propagated as warning.
 *   - Hook stderr with exit 0 → ignored (some scripts log info to stderr without failure).
 *   - Missing hook file → silently skipped (hook may not exist on every checkout).
 */

import type { Plugin } from "@opencode-ai/plugin"
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"

const POST_EDIT_HOOKS = [
  "hex-literal-detector.sh",
  "casino-terminology-guard.sh",
  "console-log-guard.sh",
  "forward-ref-guard.sh",
  "bigint-math-order-guard.sh",
  "assert-mock-mode-guard.sh",
  "randomness-source-guard.sh",
  "unlimited-approval-guard.sh",
  "biome-format.sh",
  "typecheck-on-save.sh",
  "solhint-on-sol-edit.sh",
  "solidity-compile-check.sh",
]

const PRE_EDIT_HOOKS = ["security-gate.sh"]

const PRE_BASH_HOOKS = ["bash-pretool-guard.sh", "inline-eval-guard.sh"]

const PRE_GIT_COMMIT_HOOKS = [
  "main-branch-guard.sh",
  "console-log-guard.sh",
  "todo-fixme-guard.sh",
  "security-audit-precommit.sh",
  "conventional-commit-check.sh",
  "biome-lint-precommit.sh",
]

const PRE_NPM_YARN_HOOKS = ["pnpm-enforcement.sh"]

interface ToolInput {
  tool?: string
  sessionID?: string
}

interface ToolOutput {
  args?: Record<string, unknown>
}

interface ProjectContext {
  worktree?: string
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

function extractFilePath(args: Record<string, unknown> | undefined): string | undefined {
  if (!args) return undefined
  return asString(args.filePath) ?? asString(args.file_path)
}

function extractCommand(args: Record<string, unknown> | undefined): string | undefined {
  if (!args) return undefined
  return asString(args.command)
}

function extractWorktree(project: unknown): string | undefined {
  if (project === null || typeof project !== "object") return undefined
  const candidate = (project as ProjectContext).worktree
  return asString(candidate)
}

function hasSystemMessage(stdout: string): boolean {
  // Try strict JSON parse first; fall back to substring for malformed-but-emitting hooks.
  try {
    const parsed: unknown = JSON.parse(stdout)
    if (parsed !== null && typeof parsed === "object" && "systemMessage" in parsed) {
      return true
    }
  } catch {
    // Not valid JSON — fall through to substring heuristic.
  }
  return stdout.includes('"systemMessage"')
}

function runHook(
  hookPath: string,
  projectRoot: string,
  stdin: string,
): { ok: boolean; stdout: string; stderr: string } {
  const result = spawnSync("bash", [hookPath], {
    input: stdin,
    cwd: projectRoot,
    encoding: "utf-8",
    timeout: 10_000,
    shell: false,
  })
  return {
    ok: result.status === 0,
    stdout: (result.stdout ?? "").toString(),
    stderr: (result.stderr ?? "").toString(),
  }
}

export const ClaudeHooksBridge: Plugin = async ({ project }) => {
  const projectRoot = extractWorktree(project) ?? process.cwd()
  const hooksDir = join(projectRoot, ".claude", "hooks")

  if (!existsSync(hooksDir)) {
    return {}
  }

  function runBatch(hookNames: readonly string[], stdin: string): void {
    const messages: string[] = []
    for (const name of hookNames) {
      const hookPath = join(hooksDir, name)
      if (!existsSync(hookPath)) continue
      const { ok, stdout, stderr } = runHook(hookPath, projectRoot, stdin)
      if (!ok) {
        // Only exit-non-zero counts as blocking; aggregate stderr+stdout for visibility.
        const detail = [stderr.trim(), stdout.trim()].filter(Boolean).join(" | ") || "exit non-zero"
        messages.push(`[${name}] BLOCKED: ${detail}`)
        continue
      }
      // Exit 0 + structured systemMessage → propagate as visible warning.
      if (hasSystemMessage(stdout)) {
        messages.push(`[${name}] ${stdout.trim()}`)
      }
      // stderr with exit 0 is informational — not propagated as failure.
    }
    if (messages.length > 0) {
      // Throw so the agent sees the aggregated messages (works in both pre and post events).
      throw new Error(messages.join("\n"))
    }
  }

  return {
    "tool.execute.before": async (input: ToolInput, output: ToolOutput) => {
      const tool = (input.tool ?? "").toLowerCase()

      if (tool === "bash") {
        const cmd = extractCommand(output.args) ?? ""
        const stdin = JSON.stringify({ tool_input: { command: cmd } })

        runBatch(PRE_BASH_HOOKS, stdin)
        if (cmd.startsWith("git commit")) runBatch(PRE_GIT_COMMIT_HOOKS, stdin)
        if (/^(npm|yarn)\s/.test(cmd)) runBatch(PRE_NPM_YARN_HOOKS, stdin)
        return
      }

      if (tool === "edit" || tool === "write") {
        const filePath = extractFilePath(output.args)
        if (!filePath) return
        const stdin = JSON.stringify({ tool_input: { file_path: filePath } })
        runBatch(PRE_EDIT_HOOKS, stdin)
      }
    },

    "tool.execute.after": async (input: ToolInput, output: ToolOutput) => {
      const tool = (input.tool ?? "").toLowerCase()
      if (tool !== "edit" && tool !== "write") return

      const filePath = extractFilePath(output.args)
      if (!filePath) return

      const stdin = JSON.stringify({ tool_input: { file_path: filePath } })
      runBatch(POST_EDIT_HOOKS, stdin)
    },
  }
}
