# Format on Save — PostToolUse Write|Edit
# Auto-formats with biome for TS/JS, solhint for SOL

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $filePath = $callInput.tool_input.filePath -as [string]

  if (-not $filePath) {
    exit 0
  }

  $ext = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
  $result = @()

  # Format TypeScript/JavaScript files with biome
  if ($ext -in @('.ts', '.tsx', '.js', '.jsx')) {
    try {
      $biomeOut = Invoke-Expression "pnpm biome check --write --colors=off `"$filePath`" 2>&1" -ErrorAction SilentlyContinue
      if ($LASTEXITCODE -eq 0) {
        $result += "Formateado: $filePath (biome)"
      }
    }
    catch {
      # biome not available — skip
    }
  }

  # Format Solidity files with solhint
  if ($ext -eq '.sol') {
    try {
      $solOut = Invoke-Expression "pnpm solhint --fix `"$filePath`" 2>&1" -ErrorAction SilentlyContinue
      if ($LASTEXITCODE -eq 0) {
        $result += "Formateado: $filePath (solhint)"
      }
    }
    catch {
      # solhint not available — skip
    }
  }

  # Always return allow — formatting is informational
  $msg = if ($result.Count -gt 0) { $result -join '; ' } else { "Sin cambios de formato necesarios" }
  @{
    hookSpecificOutput = @{
      hookEventName    = "PostToolUse"
      permissionDecision = "allow"
      permissionDecisionReason = $msg
    }
  } | ConvertTo-Json -Depth 5
  exit 0
}
catch {
  exit 0
}