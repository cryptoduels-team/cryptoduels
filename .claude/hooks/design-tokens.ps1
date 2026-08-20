# Design Tokens - PostToolUse Write|Edit
# Warns on hex color literals in .ts/.tsx, casino terminology in non-.md files

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $content = $callInput.tool_input.content -as [string]
  $filePath = $callInput.tool_input.filePath -as [string]

  if (-not $content -or -not $filePath) {
    exit 0
  }

  $ext = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()

  # Exempt non-markdown docs (the .ts fileFilter only skips .md and docs/)
  $pathNorm = $filePath -replace '\\', '/'

  $warnings = @()

  # Hex color literal: #rgb, #rrggbb, #rrggbbaa (WARN only in .ts/.tsx, matching hex-guard.ts fileFilter)
  if ($ext -in @('.ts', '.tsx')) {
    if ($content -match '#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3}(?:[0-9a-fA-F]{2})?)?\b') {
      $warnings += "Warning: hex color literal detectado - usar design token (var(--*) o @theme token)"
    }
  }

  # Casino terminology - exclude .md and docs/ (matching .ts CASINO_RE fileFilter)
  if ($pathNorm -notmatch '(?i)\.md$' -and $pathNorm -notmatch '(?i)/docs/') {
    $casinoPatterns = @(
      [regex]'\bcasino\b',
      [regex]'\bbet(?:t(?:ing|or|ed)?|s)?\b',
      [regex]'\bgambl(?:e|ing|er)\b',
      [regex]'\bwager(?:ing|ed|s)?\b',
      [regex]'\bjackpot\b',
      [regex]'\broulette\b',
      [regex]'\bslot\s*machine\b'
    )

    foreach ($cp in $casinoPatterns) {
      if ($content -match $cp) {
        $warnings += "Warning: terminologia casino detectada - usar duel/challenge/entry fee/prize pool"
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