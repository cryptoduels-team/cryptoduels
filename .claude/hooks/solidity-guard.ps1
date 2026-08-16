# Solidity Guard — PreToolUse Write|Edit, if: Edit(*.sol)
# Denies Math.random(), type(uint256).max, MaxUint256, block.timestamp/block.number near random/seed/winner
# Warns on division before multiply pattern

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

  $denies = @(
    @{ Pattern = [regex]'\bMath\.random\s*\('; Reason = "Blogeado: Math.random() no es seguro on-chain — usar VRF" },
    @{ Pattern = [regex]'\btype\s*\(\s*uint256\s*\)\.max\b'; Reason = "Blogeado: type(uint256).max — usar OpenZeppelin SafeCast" },
    @{ Pattern = [regex]'\bMaxUint256\b'; Reason = "Blogeado: MaxUint256 — usar SafeCast o valor especifico" },
    @{ Pattern = [regex]'\bblock\.timestamp\b.*\b(?:random|seed|winner)\b'; Reason = "Blogeado: block.timestamp como fuente de aleatoriedad" },
    @{ Pattern = [regex]'\b(?:random|seed|winner)\b.*\bblock\.timestamp\b'; Reason = "Blogeado: block.timestamp como fuente de aleatoriedad" },
    @{ Pattern = [regex]'\bblock\.number\b.*\b(?:random|seed|winner)\b'; Reason = "Blogeado: block.number como fuente de aleatoriedad" },
    @{ Pattern = [regex]'\b(?:random|seed|winner)\b.*\bblock\.number\b'; Reason = "Blogeado: block.number como fuente de aleatoriedad" },
    @{ Pattern = [regex]'\.approve\s*\(\s*(?:.*\.\s*max|type\(uint256\)\.max|MaxUint256)'; Reason = "Blogeado: approval unlimited — usar exact approval" },
    @{ Pattern = [regex]'\bblock\.hash\b'; Reason = "Blogeado: block.hash manipulable por miner/validator" }
  )

  $warnings = @()
  # Division before multiply warning
  if ($content -match '/\s*\d+\s*\*\s*\d+') {
    $warnings += "Advertencia: division antes de multiply detectado — puede causar precision loss (usa multiply/division por orden inverso)"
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