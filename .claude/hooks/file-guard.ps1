# File Guard - PreToolUse Write
# Blocks writes to sensitive paths: .env files, solcInputs, private-key, node_modules, .next, dist, artifacts, cache, settings.local.json
# Aligned with .opencode/plugins/hooks-bridge/hooks/file-guard.ts

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $filePath = $callInput.tool_input.filePath -as [string]

  if (-not $filePath) {
    exit 0
  }

  # Normalize path for matching
  $path = $filePath -replace '\\', '/'
  $path = $path -replace '^[A-Za-z]:/', '/'

  # Deny patterns (filePath only - ported from file-guard.ts)
  $denies = @(
    # 1. .env files (exact + local + production + staging + .*.local)
    @{ Pattern = [regex]'(?i)^\.env(\.(local|production|staging))?$';                 Reason = "Bloqueado: escritura a archivo .env (sensitivo)" },
    @{ Pattern = [regex]'(?i)^\.env\..+\.local$';                                      Reason = "Bloqueado: escritura a archivo .env (sensitivo)" },
    # 2. Contract deployment solcInputs
    @{ Pattern = [regex]'(?i)contracts/deployments/[^/]+/solcInputs/';                 Reason = "Bloqueado: escritura a solcInputs/ (compilacion)" },
    # 3. Private keys and keystores
    @{ Pattern = [regex]'(?i)private-key';                                             Reason = "Bloqueado: escritura a private-key/ (claves)" },
    @{ Pattern = [regex]'(?i)/keystore/';                                              Reason = "Bloqueado: escritura a keystore/ (claves)" },
    # 4. Claude/OpenCode local settings
    @{ Pattern = [regex]'(?i)\.(?:claude|opencode)/settings\.local\.json$';            Reason = "Bloqueado: escritura a settings.local.json (config local)" },
    # 5. Build artifacts / generated dirs
    @{ Pattern = [regex]'(?i)^node_modules/';                                          Reason = "Bloqueado: escritura a node_modules/" },
    @{ Pattern = [regex]'(?i)^\.next/';                                                Reason = "Bloqueado: escritura a .next/ (build)" },
    @{ Pattern = [regex]'(?i)^dist/';                                                  Reason = "Bloqueado: escritura a dist/ (build)" },
    @{ Pattern = [regex]'(?i)contracts/artifacts/';                                    Reason = "Bloqueado: escritura a contracts/artifacts/ (compilacion)" },
    @{ Pattern = [regex]'(?i)contracts/cache/';                                        Reason = "Bloqueado: escritura a contracts/cache/ (compilacion)" }
  )

  foreach ($d in $denies) {
    if ($path -match $d.Pattern) {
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

  exit 0
}
catch {
  exit 0
}