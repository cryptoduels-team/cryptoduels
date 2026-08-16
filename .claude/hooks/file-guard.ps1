# File Guard — PreToolUse Write
# Blocks writes to sensitive paths: .env files, solcInputs, private-key, node_modules, .next, dist, artifacts, cache

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $filePath = $callInput.tool_input.filePath -as [string]

  if (-not $filePath) {
    exit 0
  }

  # Normalize path for matching
  $path = $filePath -replace '\\', '/'

  $denies = @(
    @{ Pattern = [regex]'(?i)\.env(?:\.local|\.production|\.staging|\.dev)?(?:\.\w+)?$'; Reason = "Blogeado: escritura a archivo .env (sensitivo)" },
    @{ Pattern = [regex]'(?i)/\.env\b';                                          Reason = "Blogeado: escritura a archivo .env (sensitivo)" },
    @{ Pattern = [regex]'(?i)/solcInputs/';                                      Reason = "Blogeado: escritura a solcInputs/ (compilacion)" },
    @{ Pattern = [regex]'(?i)/private-key/';                                     Reason = "Blogeado: escritura a private-key/ (claves)" },
    @{ Pattern = [regex]'(?i)/keystore/';                                        Reason = "Blogeado: escritura a keystore/ (claves)" },
    @{ Pattern = [regex]'(?i)/node_modules/';                                    Reason = "Blogeado: escritura a node_modules/" },
    @{ Pattern = [regex]'(?i)/\.next/';                                          Reason = "Blogeado: escritura a .next/ (build)" },
    @{ Pattern = [regex]'(?i)/dist/';                                            Reason = "Blogeado: escritura a dist/ (build)" },
    @{ Pattern = [regex]'(?i)/contracts/artifacts/';                             Reason = "Blogeado: escritura a contracts/artifacts/ (compilacion)" },
    @{ Pattern = [regex]'(?i)/contracts/cache/';                                Reason = "Blogeado: escritura a contracts/cache/ (compilacion)" },
    @{ Pattern = [regex]'(?i)/build/';                                           Reason = "Blogeado: escritura a build/ (compilacion)" },
    @{ Pattern = [regex]'(?i)/\.git/';                                           Reason = "Blogeado: escritura a .git/" }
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