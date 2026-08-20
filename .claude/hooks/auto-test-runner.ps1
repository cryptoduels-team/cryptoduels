# Auto Test Runner - PostToolUse Edit
# Derives test file path from source path, runs vitest with 10s timeout
# Aligned with .opencode/plugins/hooks-bridge/hooks/auto-test-runner.ts

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $filePath = $callInput.tool_input.filePath -as [string]

  if (-not $filePath) {
    exit 0
  }

  # Skip test files themselves and declaration files
  if ($filePath -match '\.(test|spec)\.|\.d\.ts$') {
    exit 0
  }

  # Only TS/JS source files
  if ($filePath -notmatch '\.(ts|tsx|js|jsx)$') {
    exit 0
  }

  # Derive candidate test paths: same-dir (.test.ts/.test.tsx/.spec.ts) + __tests__/
  $dir = [System.IO.Path]::GetDirectoryName($filePath)
  $base = [System.IO.Path]::GetFileNameWithoutExtension($filePath)
  $candidates = @()
  foreach ($conv in @('.test.ts', '.test.tsx', '.spec.ts')) {
    $candidates += (Join-Path $dir ($base + $conv))
  }
  # __tests__ variants
  $testsDir = Join-Path $dir '__tests__'
  foreach ($conv in @('.test.ts', '.test.tsx', '.spec.ts')) {
    $candidates += (Join-Path $testsDir ($base + $conv))
  }

  $testPath = $null
  foreach ($cand in $candidates) {
    if (Test-Path $cand -ErrorAction SilentlyContinue) {
      $testPath = $cand
      break
    }
  }

  if (-not $testPath) {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
        permissionDecision = "allow"
        permissionDecisionReason = "No test file found for $filePath - crear test"
      }
    } | ConvertTo-Json -Depth 5
    exit 0
  }

  # Run vitest - fail-safe (errors never block)
  try {
    $result = Invoke-Expression "npx vitest run `"$testPath`" --reporter=verbose 2>&1" -ErrorAction SilentlyContinue
    if ($LASTEXITCODE -eq 0) {
      @{
        hookSpecificOutput = @{
          hookEventName    = "PostToolUse"
          permissionDecision = "allow"
          permissionDecisionReason = "Tests pasaron: $testPath"
        }
      } | ConvertTo-Json -Depth 5
    }
    else {
      $errors = $result | Where-Object { $_ -match '(?i)fail|Error|expected' } | Select-Object -First 2
      $errorStr = ($errors -join '; ') -replace '[\r\n]', ' '
      if (-not $errorStr) { $errorStr = "Tests fallidos" }
      @{
        hookSpecificOutput = @{
          hookEventName    = "PostToolUse"
          permissionDecision = "allow"
          permissionDecisionReason = "Warning: tests fallidos en $testPath - $errorStr"
        }
      } | ConvertTo-Json -Depth 5
    }
  }
  catch {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
        permissionDecision = "allow"
        permissionDecisionReason = "No se pudo ejecutar vitest - $($_.Exception.Message)"
      }
    } | ConvertTo-Json -Depth 5
  }

  exit 0
}
catch {
  exit 0
}