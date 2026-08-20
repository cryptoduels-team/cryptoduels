# Secrets Guard - PreToolUse Write|Edit
# Blocks privateKey assignments with 0x hex, AKIA AWS keys, ghp_ GitHub tokens, api_key assignments
# Aligned with .opencode/plugins/hooks-bridge/hooks/secrets-guard.ts

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $content = $callInput.tool_input.content -as [string]
  $filePath = $callInput.tool_input.filePath -as [string]

  if (-not $content -or -not $filePath) {
    exit 0
  }

  # Skip non-source files
  $sourceExts = @('.ts', '.tsx', '.js', '.jsx', '.sol', '.json', '.py', '.go', '.java', '.rs', '.rb', '.cs')
  $ext = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
  if ($ext -notin $sourceExts) {
    exit 0
  }

  # Skip markdown (docs may reference keys)
  if ([System.IO.Path]::GetExtension($filePath) -eq '.md') {
    exit 0
  }

  $denies = @(
    # 1. Private key: 64 hex chars with 0x, assigned to key-like identifier (context-sensitive)
    @{ Pattern = [regex]'(?i)\b(?:(?:private|secret|signer|operator|wallet|deployer)_?key|key|mnemonic|pk)\b\s*[:=]\s*["'']0x[0-9a-fA-F]{64}["'']'; Reason = "Bloqueado: private key hex detectada en codigo - mover a variables de entorno" },
    # 2. AWS Access Key
    @{ Pattern = [regex]'(?<![A-Z0-9])AKIA[0-9A-Z]{16}(?![A-Z0-9])'; Reason = "Bloqueado: AWS Access Key ID (AKIA) detectada - usar IAM roles o env vars" },
    # 3. GitHub Personal Access Token
    @{ Pattern = [regex]'ghp_[0-9a-zA-Z]{36}'; Reason = "Bloqueado: GitHub personal access token (ghp_) - usar secrets" },
    # 4. Generic api_key / apiKey assignment
    @{ Pattern = [regex]'(?i)(?:api_key|apiKey|apikey)\s*=\s*[''"][^''"]+'; Reason = "Bloqueado: api_key asignada con valor - usar variables de entorno" },
    # 5. eval() with string concatenation (dynamic content)
    @{ Pattern = [regex]'eval\(\s*(?:\w+\s*\+|[''"][^''"]*[''"]\s*\+|`[^`]*\$\{)'; Reason = "Bloqueado: eval() con contenido dinamico - riesgo de seguridad" },
    # 6. innerHTML with non-static content (XSS)
    @{ Pattern = [regex]'innerHTML\s*(?:=\s*[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?|\+=\s*\S)'; Reason = "Bloqueado: innerHTML con contenido dinamico (XSS) - usar textContent" }
  )

  $lines = $content -split "`n"
  foreach ($line in $lines) {
    foreach ($d in $denies) {
      if ($line -match $d.Pattern) {
        $lineNum = [Array]::IndexOf($lines, $line) + 1
        @{
          hookSpecificOutput = @{
            hookEventName    = "PreToolUse"
            permissionDecision = "deny"
            permissionDecisionReason = "$($d.Reason) (linea $lineNum)"
          }
        } | ConvertTo-Json -Depth 5
        exit 0
      }
    }
  }

  exit 0
}
catch {
  exit 0
}