# Destructive Command Guard — PreToolUse Bash
# Blocks rm -rf /, git push --force to main/master, git reset --hard, fork bombs, npm publish, eval/dangerous patterns

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $command = $callInput.tool_input.command -as [string]

  if (-not $command) {
    exit 0
  }

  # Pattern : Reason mapping — must maintain order; check more specific first
  $denies = @(
    @{ Pattern = [regex]'(?i)\bDROP\s+TABLE\b';                     Reason = "Bloqueado: DROP TABLE destruye datos permanentemente" },
    @{ Pattern = [regex]'^\s*rm\s+-rf\s+/\s*(?:;|$|\-\-|\s)';      Reason = "Bloqueado: rm -rf / es destructivo irreversible" },
    @{ Pattern = [regex]'^\s*rm\s+-rf\s+$';                         Reason = "Bloqueado: rm -rf sin especificar destino" },
    @{ Pattern = [regex]'^\s*dd\s+.*of=/dev/';                       Reason = "Bloqueado: dd a /dev/ destruye el disco" },
    @{ Pattern = [regex]':\(\)\{:\(\)|\(\):\{[^\}]*\}\{';            Reason = "Bloqueado: fork bomb detectado" },
    @{ Pattern = [regex]'^\s*rm\s+-rf\s+/[^/]';                     Reason = "Bloqueado: rm -rf path absoluto es peligroso" },
    @{ Pattern = [regex]'\bnew\s+Function\s*\(';                     Reason = "Bloqueado: new Function() ejecuta codigo dinamico (RCE)" },
    @{ Pattern = [regex]'^\s*eval\s+\(';                             Reason = "Bloqueado: eval() ejecuta codigo arbitrario" },
    @{ Pattern = [regex]'\beval\(';                                   Reason = "Bloqueado: eval() ejecuta codigo dinamico" },
    @{ Pattern = [regex]'(?i)\b(?:push|push-to)\b.*(?:--force-with-lease|--force|-f).*\b(?:main|master)\b'; Reason = "Bloqueado: git push --force a main/master puede borrar historial" },
    @{ Pattern = [regex]'(?i)\bgit\s+reset\s+--hard\b.*\b(?:main|master)\b'; Reason = "Bloqueado: git reset --hard en main/master pierde commits" },
    @{ Pattern = [regex]'(?i)\bnpm\s+publish\b(?!.*--dry-run)';      Reason = "Bloqueado: npm publish sin --dry-run (irreversible)" }
  )

  foreach ($d in $denies) {
    if ($command -match $d.Pattern) {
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
  # Parse error or empty input — allow through
  exit 0
}