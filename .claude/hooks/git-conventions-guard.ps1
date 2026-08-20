# Git Conventions Guard - PreToolUse Bash
# Blocks git push to main/master, npm/yarn commands (use pnpm), non-conventional commit messages

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $command = $callInput.tool_input.command -as [string]

  if (-not $command) {
    exit 0
  }

  # --- Deny: push to protected branch (main/master) ---
  # Anchored to start, bounded by command separators so chained commands like
  # `git push ...; gh pr create --base main` are NOT blocked.
  # main/master must be a complete ref segment: feature/main, main-branch,
  # main2, dev/main are all allowed.
  $pushRegex = [regex]'(?i)^git\s+push\b[^;&|]*(?:(?<=origin\/)|(?<![\w/]))(?:main|master)(?![\w-])'
  if ($pushRegex.IsMatch($command)) {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PreToolUse"
        permissionDecision = "deny"
        permissionDecisionReason = "Bloqueado: push a main/master detectado - usa branch de feature y PR"
      }
    } | ConvertTo-Json -Depth 5
    exit 0
  }

  # --- Deny: npm/yarn instead of pnpm ---
  if ($command -match '(?i)^(?:npm|yarn)\s') {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PreToolUse"
        permissionDecision = "deny"
        permissionDecisionReason = "Bloqueado: npm o yarn detectado - este proyecto usa pnpm, usar pnpm"
      }
    } | ConvertTo-Json -Depth 5
    exit 0
  }

  # --- Validate conventional commit messages ---
  if ($command -match '(?i)^git\s+commit\b') {
    $commitMsg = $null

    # Try -m "message", --message "message", -m 'message'
    $m = [regex]::Match($command, '(?:^|[\s;&|])git\s+commit\b.*?--?message\s+["'']([^"'']+)["'']')
    if ($m.Success) {
      $commitMsg = $m.Groups[1].Value
    }
    if (-not $commitMsg) {
      $m = [regex]::Match($command, '(?:^|[\s;&|])git\s+commit\b.*-m\s+["'']([^"'']+)["'']')
      if ($m.Success) {
        $commitMsg = $m.Groups[1].Value
      }
    }

    if ($commitMsg) {
      # Conventional commit: type(scope)!?: description (beta scope optional)
      $conventionalRe = '^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\(\w+\))?(!)?: .+'
      if ($commitMsg -notmatch $conventionalRe) {
        @{
          hookSpecificOutput = @{
            hookEventName    = "PreToolUse"
            permissionDecision = "deny"
            permissionDecisionReason = "Bloqueado: mensaje de commit no convencional - formato: type(scope): descripcion (ej: feat(hooks): agrega guard)"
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