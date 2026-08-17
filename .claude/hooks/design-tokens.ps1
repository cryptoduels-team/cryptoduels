# Design Tokens — PostToolUse Write|Edit
# Warns on hex color literals in .ts/.tsx, casino terminology in non-.md files

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $content = $callInput.tool_input.content -as [string]
  $filePath = $callInput.tool_input.filePath -as [string]

  if (-not $content -or -not $filePath) {
    exit 0
  }

  $ext = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()

  # Exempt non-source files
  if ($ext -notin @('.ts', '.tsx', '.js', '.jsx', '.css', '.scss', '.sol')) {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
        permissionDecision = "allow"
        permissionDecisionReason = "OK"
      }
    } | ConvertTo-Json -Depth 5
    exit 0
  }

  $warnings = @()

  # Warn on hex color literals in TS/JS files
  if ($ext -in @('.ts', '.tsx', '.js', '.jsx')) {
    if ($content -match '#[0-9a-fA-F]{3,8}\b') {
      $warnings += "Warning: hex color literal detectado — usar CSS variable token (e.g. var(--color-primary))"
    }
  }

  # Casino terminology in non-markdown files
  if ($ext -ne '.md') {
    $casinoPatterns = @(
      [regex]'\bcasino\b',
      [regex]'\bbet\b',
      [regex]'\bgambl\b',
      [regex]'\bwager\b',
      [regex]'\bjackpot\b',
      [regex]'\broulette\b',
      [regex]'\bslot\s*machine\b',
      [regex]'\bgamble\b',
      [regex]'\bslot\b'
    )

    foreach ($cp in $casinoPatterns) {
      if ($content -match $cp) {
        $warnings += "Warning: terminologia casino detectada (pattern: $($cp.ToString())) — verificar si es apropiado"
        break  # One warning is enough
      }
    }
  }

  if ($warnings.Count -gt 0) {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
        permissionDecision = "allow"
        permissionDecisionReason = ($warnings -join "; ")
      }
    } | ConvertTo-Json -Depth 5
  }
  else {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
        permissionDecision = "allow"
        permissionDecisionReason = "OK"
      }
    } | ConvertTo-Json -Depth 5
  }

  exit 0
}
catch {
  exit 0
}