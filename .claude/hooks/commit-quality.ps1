# Commit Quality - PreToolUse Bash, if: Bash(git commit *)
# Runs pnpm audit and biome lint before allowing commit.
#
# NOTE: this is the Claude Code (PowerShell) twin of
# .opencode/plugins/hooks-bridge/hooks/commit-quality.ts (OpenCode plugin).
# They intentionally duplicate the audit+lint gates because each agent
# runtime owns its own hook subsystem; keep behavior in sync when you touch
# one (audit → deny on vulns, biome lint on staged code files only).

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $command = $callInput.tool_input.command -as [string]

  if (-not $command) {
    exit 0
  }

  # Only run on git commit commands
  if ($command -notmatch '(?i)\bgit\s+commit\b') {
    exit 0
  }

  $auditFailed = $false
  $lintFailed = $false

  # Run pnpm audit - fail closed on vulnerability findings (aligns with commit-quality.ts)
  try {
    $auditOut = Invoke-Expression 'pnpm audit --audit-level moderate 2>&1' -ErrorAction SilentlyContinue
    $auditExit = $LASTEXITCODE
    if ($auditExit -and $auditExit -gt 0) {
      # Non-zero exit means vulnerabilities found (same semantics as execFileAsync in .ts)
      $auditFailed = $true
    }
  }
  catch {
    # Tool not installed (ENOENT) - allow (matches .ts)
  }

  # Run biome lint on staged code files only. Passing explicit paths avoids
  # biome's exit-code-1 on "no files processed" when only non-code files
  # (e.g. vercel.json) are staged. --diagnostic-level=error only fails on real
  # errors, not formatting warnings.
  # Note: biome always ignores package.json (not lintable), so exclude it here —
  # otherwise passing it explicitly makes biome exit 1 with "no files processed"
  # and every commit that touches package.json gets blocked.
  try {
    $stagedFiles = Invoke-Expression 'git diff --cached --name-only --diff-filter=d 2>&1' -ErrorAction Stop
    $stagedCodeFiles = @()
    foreach ($f in $stagedFiles) {
      if ($f -match '\.(ts|tsx|js|jsx|json)$' -and $f -notmatch '(^|/)package\.json$') {
        $stagedCodeFiles += $f
      }
    }
    if ($stagedCodeFiles.Count -gt 0) {
      $biomeRunner = Get-Command pnpm -ErrorAction SilentlyContinue
      if ($biomeRunner) {
        & $biomeRunner.Source biome check --diagnostic-level=error $stagedCodeFiles 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0) {
          $lintFailed = $true
        }
      }
    }
  }
  catch {
    # biome might not be installed - skip
  }

  if ($auditFailed -or $lintFailed) {
    $reason = @()
    if ($auditFailed) {
      $reason += "pnpm audit detecto vulnerabilidades"
    }
    if ($lintFailed) {
      $reason += "biome lint detecto errores"
    }
    @{
      hookSpecificOutput = @{
        hookEventName    = "PreToolUse"
        permissionDecision = "deny"
        permissionDecisionReason = ("Bloqueado: " + ($reason -join "; "))
      }
    } | ConvertTo-Json -Depth 5
    exit 0
  }

  exit 0
}
catch {
  exit 0
}