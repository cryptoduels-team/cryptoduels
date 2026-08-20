# Code Hygiene - PostToolUse Write|Edit
# Denies files over 400 lines, warns on console.log, debugger, TODO/FIXME without issue reference
# Aligned with .opencode/plugins/hooks-bridge/hooks/code-hygiene.ts

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $filePath = $callInput.tool_input.filePath -as [string]
  $content = $callInput.tool_input.content -as [string]

  if (-not $filePath) {
    exit 0
  }

  # Exempt test files, markdown, generated files
  $exemptPatterns = @(
    '\.test\.ts(x?)$',
    '\.spec\.ts(x?)$',
    '\.d\.ts$',
    '\.md(x?)$',
    'generated',
    'node_modules',
    '\.next',
    'dist'
  )

  foreach ($ep in $exemptPatterns) {
    if ($filePath -match $ep) {
      @{
        hookSpecificOutput = @{
          hookEventName    = "PostToolUse"
          permissionDecision = "allow"
          permissionDecisionReason = "OK (exento: $ep)"
        }
      } | ConvertTo-Json -Depth 5
      exit 0
    }
  }

  $warnings = @()
  $denied = $false
  $denyReason = ""

  # Check line count (400 line limit) - only for source files (ts/tsx/js/jsx/sol)
  if ($content -and $filePath -match '\.(ts|tsx|js|jsx|sol)$') {
    $lineCount = ($content -split "`n").Count
    if ($lineCount -gt 400) {
      $denied = $true
      $denyReason = "Bloqueado: $filePath tiene $lineCount lineas (maximo: 400)"
    }
  }

  # Warn on TODO/FIXME/XXX/HACK without issue reference
  if (-not $denied -and $content) {
    $hasStaleTodo = $false
    foreach ($line in ($content -split "`n")) {
      if ($line -match '\b(?:TODO|FIXME|XXX|HACK)\b') {
        if ($line -notmatch '[(\#\d+\)?]') {
          $hasStaleTodo = $true
          break
        }
      }
    }
    if ($hasStaleTodo) {
      $warnings += "TODO/FIXME sin referencia de issue - usar #NNN (ej: TODO(#123))"
    }
  }

  # Warn on hygiene issues
  $hygieneChecks = @(
    @{ Pattern = [regex]'\bconsole\.log\s*\('; Warning = "console.log residual - usar logging estructurado" },
    @{ Pattern = [regex]'\bdebugger\s*;'; Warning = "debugger detectado - remover antes de commit" },
    @{ Pattern = [regex]'\bforwardRef\s*\('; Warning = "forwardRef detectado - React 19 pasa ref como prop regular" }
  )

  if ($content) {
    foreach ($hc in $hygieneChecks) {
      if ($content -match $hc.Pattern) {
        $warnings += $hc.Warning
      }
    }
  }

  if ($denied) {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
        permissionDecision = "deny"
        permissionDecisionReason = $denyReason
      }
    } | ConvertTo-Json -Depth 5
  }
  elseif ($warnings.Count -gt 0) {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
        permissionDecision = "allow"
        permissionDecisionReason = ("Warning: " + ($warnings -join "; "))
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