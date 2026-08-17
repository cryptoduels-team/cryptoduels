# Code Hygiene — PostToolUse Write|Edit
# Denies files over 400 lines, warns on console.log, debugger, TODO/FIXME without issue reference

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

  # Check line count (400 line limit for source files)
  if ($content) {
    $lineCount = ($content -split "`n").Count
    if ($lineCount -gt 400) {
      $denied = $true
      $denyReason = "Blogeado: $filePath tiene $lineCount lineas (maximo: 400)"
    }
  }

  # Check if file exists and count lines
  if (-not $denied -and (Test-Path $filePath)) {
    $fileLines = (Get-Content $filePath -ErrorAction SilentlyContinue).Count
    if ($fileLines -gt 400) {
      $denied = $true
      $denyReason = "Blogeado: $filePath tiene $fileLines lineas (maximo: 400)"
    }
  }

  # Warn on code hygiene issues
  $hygieneChecks = @(
    @{ Pattern = [regex]'\bconsole\.log\s*\('; Warning = "console.log residual — usar logging estructurado" },
    @{ Pattern = [regex]'\bdebugger\s*;'; Warning = "debugger detectado — remover antes de commit" },
    @{ Pattern = [regex]'\bforwardRef\s*\('; Warning = "forwardRef detectado — verificar si es necesario" },
    @{ Pattern = [regex]'\bTODO(?!\(\d+\))'; Warning = "TODO sin referencia de issue — usar #NNN (e.g. TODO(#123))" },
    @{ Pattern = [regex]'\bFIXME(?!\(\d+\))'; Warning = "FIXME sin referencia de issue — usar #NNN (e.g. FIXME(#123))" }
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