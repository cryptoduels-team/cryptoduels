# Commit Quality — PreToolUse Bash, if: Bash(git commit *)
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

  # Run pnpm audit
  try {
    $auditOut = Invoke-Expression 'pnpm audit --json 2>&1' -ErrorAction Stop
    $auditData = $auditOut | ConvertFrom-Json -ErrorAction Stop
    if ($auditData -and $auditData.metadata -and $auditData.metadata.vulnerabilities) {
      $vulns = $auditData.metadata.vulnerabilities
      $total = 0
      foreach ($key in $vulns.PSObject.Properties.Name) {
        $total += [int]$vulns.$key
      }
      if ($total -gt 0) {
        $auditFailed = $true
      }
    }
  }
  catch {
    # pnpm audit might not exist or fail — skip
  }

  # Run biome lint on staged files only
  try {
    $stagedFiles = Invoke-Expression 'git diff --cached --name-only --diff-filter=d 2>&1' -ErrorAction Stop
    $stagedTsFiles = @()
    foreach ($f in $stagedFiles) {
      if ($f -match '\.(ts|tsx|js|jsx)$') {
        $stagedTsFiles += $f
      }
    }
    if ($stagedTsFiles.Count -gt 0) {
      $biomeArgs = 'pnpm biome check --diagnostic-level=error ' + ($stagedTsFiles -join ' ')
      $biomeOut = Invoke-Expression $biomeArgs -ErrorAction Stop
      if ($LASTEXITCODE -ne 0) {
        $lintFailed = $true
      }
    }
  }
  catch {
    # biome might not be installed — skip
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
        permissionDecisionReason = ("Blogeado: " + ($reason -join "; "))
      }
    } | ConvertTo-Json -Depth 5
    exit 0
  }

  exit 0
}
catch {
  exit 0
}