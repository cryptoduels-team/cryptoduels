# Commit Quality - PreToolUse Bash, if: Bash(git commit *)
# Runs pnpm audit and biome lint before allowing commit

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

  # Run biome lint on staged files only (--staged is native in biome 2.5.7+,
  # --quiet was removed; --diagnostic-level=error only fails on real errors)
  try {
    $biomeOut = Invoke-Expression 'pnpm biome check --staged --diagnostic-level=error 2>&1' -ErrorAction Stop
    if ($LASTEXITCODE -ne 0) {
      $lintFailed = $true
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