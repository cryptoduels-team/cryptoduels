# Git Conventions Guard - PreToolUse Bash
# Blocks git push to main/master, npm/yarn commands (use pnpm), non-conventional commit messages

try {
   = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
   = .tool_input.command -as [string]

  if (-not ) {
    exit 0
  }

  # Block git push to main/master (not --force first, that is a different guard)
  if ( -match '(?i)\bgit\s+push\b.*(?:main|master)\b') {
    if ( -notmatch '\-\-force') {
      @{
        hookSpecificOutput = @{
          hookEventName    = "PreToolUse"
          permissionDecision = "deny"
          permissionDecisionReason = "Bloqueado: git push a main/master usa branch de feature"
        }
      } | ConvertTo-Json -Depth 5
      exit 0
    }
  }

  # Block npm/yarn commands (enforce pnpm)
  if ( -match '(?i)\bnpm\s' -and  -match '(?i)\bnpm\s+(?:install|i|add|remove|run)') {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PreToolUse"
        permissionDecision = "deny"
        permissionDecisionReason = "Bloqueado: usar npm el proyecto usa pnpm"
      }
    } | ConvertTo-Json -Depth 5
    exit 0
  }
  if ( -match '(?i)\byarn\s' -and  -match '(?i)\byarn\s+(?:add|remove|run|install)') {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PreToolUse"
        permissionDecision = "deny"
        permissionDecisionReason = "Bloqueado: usar yarn el proyecto usa pnpm"
      }
    } | ConvertTo-Json -Depth 5
    exit 0
  }

  # Validate conventional commit messages
  if ( -match '(?i)\bgit\s+commit\b') {
     = 

    # Try -m "message"
    if ( -match '-m\s+"([^"]*)"') {
       = [regex]::Match(, '-m\s+"([^"]*)"')
      if (.Success) {  = .Groups[1].Value }
    }

    # Try --message "message"
    if (-not  -and  -match '--message\s+"([^"]*)"') {
       = [regex]::Match(, '--message\s+"([^"]*)"')
      if (.Success) {  = .Groups[1].Value }
    }

    # Try -m 'message' (single quote)
    if (-not  -and  -match "-m\s+'([^']*)'") {
       = [regex]::Match(, "-m\s+'([^']*)'")
      if (.Success) {  = .Groups[1].Value }
    }

    if () {
       = '^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\(\w+\))?(!)?: .+'
      if ( -notmatch ) {
        @{
          hookSpecificOutput = @{
            hookEventName    = "PreToolUse"
            permissionDecision = "deny"
            permissionDecisionReason = "Bloqueado: mensaje no convencional - formato: type(scope): description"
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
