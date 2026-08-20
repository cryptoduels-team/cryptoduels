# Solidity Guard - PreToolUse Write|Edit, if: Edit(*.sol)
# Denies Math.random(), type(uint256).max, MaxUint256, block.timestamp/block.number near random/seed/winner
# Warns on division before multiply pattern; mocks without assertMockMode
# Aligned with .opencode/plugins/hooks-bridge/hooks/solidity-guard.ts

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $content = $callInput.tool_input.content -as [string]
  $filePath = $callInput.tool_input.filePath -as [string]
  $toolName = $callInput.tool_name -as [string]

  if (-not $content -or $toolName -ne 'Edit') {
    exit 0
  }

  $ext = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
  if ($ext -ne '.sol') {
    exit 0
  }

  # --- Deny rules (ported from solidity-guard.ts) ---
  $denies = @(
    # 1. Unlimited approve (MaxUint256)
    @{ Pattern = [regex]'(?i)type\s*\(\s*uint256\s*\)\s*\.\s*max|MaxUint256'; Reason = "Bloqueado: approval unlimited (MaxUint256) - usar exact approval amount" },
    # 2. Math.random() as seed
    @{ Pattern = [regex]'\bMath\s*\.\s*random\s*\(';                                                Reason = "Bloqueado: Math.random() no es seguro on-chain - usar VRF" },
    # 3. block.timestamp / block.number as randomness
    @{ Pattern = [regex]'(?i)\b(?:block\.timestamp|block\.number)\b[\s\S]{0,40}(?:random|seed|winner|%|mod)'; Reason = "Bloqueado: block.timestamp/block.number como fuente de aleatoriedad - usar VRF" },
    # 4. block.hash (manipulable)
    @{ Pattern = [regex]'\bblock\.hash\b';                                                         Reason = "Bloqueado: block.hash manipulable por miner/validator" }
  )

  # --- Warn rules ---
  $warnings = @()
  # Division before multiply: a * (b / c) loses precision
  if ($content -match '\*\s*\(?\s*\w+\s*\/\s*\w+') {
    $warnings += "Division antes de multiply detectado - multiplicar ANTES de dividir (a*b)/c para evitar perdida de precision"
  }

  # Mock files missing assertMockMode()
  if ($filePath -match '[\\/]Mock' -and $content -notmatch '\bassertMockMode\s*\(') {
    $warnings += "Archivo Mock sin assertMockMode() - agregar assertMockMode() a nivel de modulo para evitar datos mock en produccion"
  }

  foreach ($d in $denies) {
    if ($content -match $d.Pattern) {
      @{
        hookSpecificOutput = @{
          hookEventName    = "PreToolUse"
          permissionDecision = "deny"
          permissionDecisionReason = $d.Reason
        }
      } | ConvertTo-Json -Depth 5
      exit 0
    }
  }

  if ($warnings.Count -gt 0) {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PreToolUse"
        permissionDecision = "allow"
        permissionDecisionReason = ("Warning: " + ($warnings -join "; "))
      }
    } | ConvertTo-Json -Depth 5
  }
  else {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PreToolUse"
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