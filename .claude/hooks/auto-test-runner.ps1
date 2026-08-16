# Auto Test Runner — PostToolUse Edit
# Derives test file path from source path, runs vitest with 10s timeout

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $filePath = $callInput.tool_input.filePath -as [string]

  if (-not $filePath) {
    exit 0
  }

  # Derive test file path
  $testPath = $filePath

  # src/components/foo.tsx -> src/components/foo.test.tsx
  $testPath = $testPath -replace '\.tsx$', '.test.tsx'
  $testPath = $testPath -replace '\.ts$', '.test.ts'
  $testPath = $testPath -replace '\.jsx$', '.test.jsx'
  $testPath = $testPath -replace '\.js$', '.test.js'

  # Also check for __tests__ directory pattern
  if ($testPath -match '/src/') {
    $altPath = $testPath -replace '/src/', '/src/__tests__/'
    if (Test-Path $altPath -ErrorAction SilentlyContinue) {
      $testPath = $altPath
    }
  }

  # Check if test file exists
  if (-not (Test-Path $testPath -ErrorAction SilentlyContinue)) {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
        permissionDecision = "allow"
        permissionDecisionReason = "No test file found at $testPath — crear test para $filePath"
      }
    } | ConvertTo-Json -Depth 5
    exit 0
  }

  # Run vitest with timeout
  try {
    $result = Invoke-Expression "npx vitest run `"$testPath`" --no-threads 2>&1" -ErrorAction SilentlyContinue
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
      # Extract error summary
      $errors = $result | Where-Object { $_ -match '(?i)fail|Error|expected' } | Select-Object -First 2
      $errorStr = ($errors -join '; ') -replace '[\r\n]', ' '
      if (-not $errorStr) { $errorStr = "Tests fallidos" }
      @{
        hookSpecificOutput = @{
          hookEventName    = "PostToolUse"
          permissionDecision = "allow"
          permissionDecisionReason = "Warning: tests fallidos en $testPath — $errorStr"
        }
      } | ConvertTo-Json -Depth 5
    }
  }
  catch {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
        permissionDecision = "allow"
        permissionDecisionReason = "No se pudo ejecutar vitest — $($_.Exception.Message)"
      }
    } | ConvertTo-Json -Depth 5
  }

  exit 0
}
catch {
  exit 0
}