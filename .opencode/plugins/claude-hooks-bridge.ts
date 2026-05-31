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
 * Hooks receive stdin as JSON { tool_name, tool_input: { file_path | command } },
 * mirroring Claude Code's contract so the same .sh scripts run unchanged.
 *
 * Hook output contract (see .claude/hooks/lib/emit.sh):
 *   stdout JSON .hookSpecificOutput.permissionDecision === "deny" → block the tool
 *   stdout JSON .systemMessage → surface as warning
 *   The decision lives in the JSON, NOT the exit code. On Windows Git Bash the
 *   hooks frequently exit non-zero (SIGPIPE from `head` under `set -e`) while
 *   still emitting valid JSON — so the exit code is unreliable and we parse
 *   stdout regardless. A hook is only a "crash" if it produced no parseable
 *   JSON AND exited non-zero (or timed out) → fail-closed in "block" mode.
 *
 * Both pre and post batches throw on a finding so the agent sees it. In post
 * (warn) mode the edit has already been written; the throw surfaces the warning
 * for the agent to act on, it does not undo the write.
 *
 * Missing hook file → silently skipped (hook may not exist on every checkout).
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

interface HookResult {
  status: number | null
  stdout: string
}

interface HookDecision {
  parsed: boolean
  deny: boolean
  reason: string | undefined
  warning: string | undefined
}

type BatchMode = "block" | "warn"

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
  return asString((project as ProjectContext).worktree)
}

/**
 * Parse a Claude Code hook's stdout JSON into a normalized decision.
 * Tolerates non-JSON stdout (parsed=false = nothing to report).
 */
function parseDecision(stdout: string): HookDecision {
  const empty: HookDecision = { parsed: false, deny: false, reason: undefined, warning: undefined }
  // Strip CR: jq on Windows Git Bash emits CRLF, and a stray \r inside the JSON
  // body breaks JSON.parse for multi-line escaped values (e.g. push-to-main reason).
  const trimmed = stdout.replace(/\r/g, "").trim()
  if (!trimmed.startsWith("{")) return empty

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return empty
  }
  if (parsed === null || typeof parsed !== "object") return empty

  const root = parsed as Record<string, unknown>
  const hso =
    root.hookSpecificOutput !== null && typeof root.hookSpecificOutput === "object"
      ? (root.hookSpecificOutput as Record<string, unknown>)
      : undefined

  return {
    parsed: true,
    deny: asString(hso?.permissionDecision) === "deny",
    reason: asString(hso?.permissionDecisionReason),
    warning: asString(root.systemMessage),
  }
}

function runHook(hookPath: string, projectRoot: string, stdin: string): HookResult {
  const result = spawnSync("bash", [hookPath], {
    input: stdin,
    cwd: projectRoot,
    encoding: "utf-8",
    timeout: 10_000,
    shell: false,
  })
  return {
    status: result.status,
    stdout: (result.stdout ?? "").toString(),
  }
}

export const ClaudeHooksBridge: Plugin = async ({ project }) => {
  const projectRoot = extractWorktree(project) ?? process.cwd()
  const hooksDir = join(projectRoot, ".claude", "hooks")

  if (!existsSync(hooksDir)) {
    return {}
  }

  function runBatch(hookNames: readonly string[], stdin: string, mode: BatchMode): void {
    const blockers: string[] = []
    const warnings: string[] = []

    for (const name of hookNames) {
      const hookPath = join(hooksDir, name)
      if (!existsSync(hookPath)) continue

      const { status, stdout } = runHook(hookPath, projectRoot, stdin)
      const decision = parseDecision(stdout)

      // The decision lives in stdout JSON. Exit code is unreliable on Windows
      // Git Bash (SIGPIPE under set -e), so we parse regardless of status.
      if (decision.parsed) {
        if (decision.deny) {
          blockers.push(`[${name}] ${decision.reason ?? "blocked"}`)
        } else if (decision.warning) {
          warnings.push(`[${name}] ${decision.warning}`)
        }
        continue
      }

      // No parseable JSON: a crash only if the hook also failed/timed out.
      // A clean exit with empty stdout just means "nothing to report".
      if (status === null && mode === "block") {
        blockers.push(`[${name}] timed out`)
      } else if (status !== 0 && status !== null && mode === "block") {
        blockers.push(`[${name}] crashed (exit ${status}), no output`)
      }
    }

    const messages = [...blockers, ...warnings]
    if (messages.length > 0) {
      // Throw so the agent sees the aggregated reasons. In warn (post) mode the
      // write already happened — this surfaces the warning, it does not undo it.
      throw new Error(messages.join("\n"))
    }
  }

  return {
    "tool.execute.before": async (input: ToolInput, output: ToolOutput) => {
      const tool = (input.tool ?? "").toLowerCase()

      if (tool === "bash") {
        const cmd = extractCommand(output.args) ?? ""
        // Claude Code hooks read tool_name + tool_input.command from stdin.
        const stdin = JSON.stringify({ tool_name: "Bash", tool_input: { command: cmd } })

        runBatch(PRE_BASH_HOOKS, stdin, "block")
        if (cmd.startsWith("git commit")) runBatch(PRE_GIT_COMMIT_HOOKS, stdin, "block")
        if (/^(npm|yarn)\s/.test(cmd)) runBatch(PRE_NPM_YARN_HOOKS, stdin, "block")
        return
      }

      if (tool === "edit" || tool === "write") {
        const filePath = extractFilePath(output.args)
        if (!filePath) return
        const stdin = JSON.stringify({ tool_name: "Edit", tool_input: { file_path: filePath } })
        runBatch(PRE_EDIT_HOOKS, stdin, "block")
      }
    },

    "tool.execute.after": async (input: ToolInput, output: ToolOutput) => {
      const tool = (input.tool ?? "").toLowerCase()
      if (tool !== "edit" && tool !== "write") return

      const filePath = extractFilePath(output.args)
      if (!filePath) return

      const stdin = JSON.stringify({ tool_name: "Edit", tool_input: { file_path: filePath } })
      runBatch(POST_EDIT_HOOKS, stdin, "warn")
    },
  }
}
