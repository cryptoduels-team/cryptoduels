# Solidity Compile Check - PostToolUse Write|Edit, if: Edit(*.sol)
# Runs hardhat compile after editing .sol files

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $filePath = $callInput.tool_input.filePath -as [string]
  $toolName = $callInput.tool_name -as [string]

  if (-not $filePath -or $toolName -ne 'Edit') {
    exit 0
  }

  $ext = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
  if ($ext -ne '.sol') {
    exit 0
  }

  try {
    $compileOut = Invoke-Expression 'pnpm hardhat compile 2>&1' -ErrorAction Stop
    if ($LASTEXITCODE -eq 0 -or $compileOut -match 'Compiled') {
      @{
        hookSpecificOutput = @{
          hookEventName    = "PostToolUse"
          permissionDecision = "allow"
          permissionDecisionReason = "Solidity compilado exitosamente"
        }
      } | ConvertTo-Json -Depth 5
    }
    else {
      # Extract error lines
      $errors = $compileOut | Where-Object { $_ -match '(?i)error|Error' } | Select-Object -First 3
      $errorStr = ($errors -join '; ') -replace '[\r\n]', ' '
      if (-not $errorStr) { $errorStr = "Errores de compilacion" }
      @{
        hookSpecificOutput = @{
          hookEventName    = "PostToolUse"
          permissionDecision = "allow"
          permissionDecisionReason = ("Warning: compilacion fallida - $errorStr")
        }
      } | ConvertTo-Json -Depth 5
    }
  }
  catch {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
        permissionDecision = "allow"
        permissionDecisionReason = "Warning: no se pudo ejecutar hardhat compile ($($_.Exception.Message))"
      }
    } | ConvertTo-Json -Depth 5
  }

  exit 0
}
catch {
  exit 0
}