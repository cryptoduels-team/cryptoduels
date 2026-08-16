# Secrets Guard — PreToolUse Write|Edit
# Blocks privateKey assignments with 0x hex, AKIA AWS keys, ghp_ GitHub tokens, api_key assignments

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

  $denies = @(
    @{ Pattern = [regex]'(?:private\s*Key|privateKey)\s*[=:]\s*["\x27]0x[0-9a-fA-F]{64}["\x27]'; Reason = "Bloqueado: private key hex detectada" },
    @{ Pattern = [regex]'(?:private\s*Key|privateKey)\s*[=:]\s*["\x27]0x[0-9a-fA-F]{2,}["\x27]'; Reason = "Bloqueado: private key asignada con valor hex" },
    @{ Pattern = [regex]'AKIA[0-9A-Z]{16}';                                  Reason = "Bloqueado: AWS Access Key ID (AKIA) detectada" },
    @{ Pattern = [regex]'ghp_[0-9a-zA-Z]{36}';                               Reason = "Bloqueado: GitHub personal access token (ghp_)" },
    @{ Pattern = [regex]'\b(api[_-]?key|apiKey|api_key)\s*[=:]\s*["\x27][^"\x27]{8,}["\x27]'; Reason = "Bloqueado: api_key asignada con valor" },
    @{ Pattern = [regex]'\b(api[_-]?key|apiKey|api_key)\s*[=:]\s*\w+\+\d';   Reason = "Bloqueado: api_key asignada con expresion dinamica" },
    @{ Pattern = [regex]'\beval\s*\(\s*(?:.*\+|.*\.|\w+\s*\+\s*\w)';        Reason = "Bloqueado: eval con concatenacion dinamica" },
    @{ Pattern = [regex]'\.innerHTML\s*=\s*(?:.*\+|.*\.|\w+\s*\+\s*\w)';     Reason = "Bloqueado: innerHTML con valor dinamico (XSS)" },
    @{ Pattern = [regex]'\bsecret[_-]?key\s*[=:]\s*["\x27][^"\x27]{8,}["\x27]'; Reason = "Bloqueado: secret_key asignada con valor" },
    @{ Pattern = [regex]'\b(password|passwd|pwd)\s*[=:]\s*["\x27][^"\x27]{6,}["\x27]'; Reason = "Bloqueado: password hardcodeada" },
    @{ Pattern = [regex]'\b(mnemonic|seed)\s*[=:]\s*["\x27][^"\x27]{10,}["\x27]'; Reason = "Bloqueado: mnemonic/seed hardcodeado" },
    @{ Pattern = [regex]'\b(bearer|Bearer)\s+[A-Za-z0-9\-._~+/]+=*\s*$';    Reason = "Bloqueado: bearer token hardcodeado" }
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
            permissionDecisionReason = "$d.Reason (linea $lineNum)"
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