# Evidence Guard — PostToolUse Bash
# Records test/build command executions to .claude/evidence.json for audit trail

$EVIDENCE_FILE = Join-Path $PSScriptRoot '..' 'evidence.json'
$MAX_ENTRIES = 50

$COMMAND_PATTERNS = @(
  'vitest',
  'hardhat test',
  'npm test',
  'npm run build',
  'turbo run test',
  'turbo run build',
  'pnpm test',
  'pnpm run build'
)

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $command = $callInput.tool_input.command -as [string]

  if (-not $command) {
    exit 0
  }

  $matched = $false
  foreach ($pattern in $COMMAND_PATTERNS) {
    if ($command -match [regex]::Escape($pattern)) {
      $matched = $true
      break
    }
  }

  if (-not $matched) {
    exit 0
  }

  # Read existing entries
  $entries = @()
  if (Test-Path $EVIDENCE_FILE) {
    try {
      $raw = Get-Content $EVIDENCE_FILE -Raw -ErrorAction Stop
      $parsed = $raw | ConvertFrom-Json -ErrorAction Stop
      if ($parsed -is [System.Array]) {
        $entries = $parsed
      }
    } catch {
      $entries = @()
    }
  }

  # Append new entry
  $newEntry = [PSCustomObject]@{
    command   = $command
    timestamp = (Get-Date).ToString('o')
  }
  $entries += $newEntry

  # Trim to MAX_ENTRIES (keep last N)
  if ($entries.Count -gt $MAX_ENTRIES) {
    $entries = $entries[($entries.Count - $MAX_ENTRIES)..($entries.Count - 1)]
  }

  # Write back
  $entries | ConvertTo-Json -Depth 5 | Set-Content $EVIDENCE_FILE -Encoding UTF8

  exit 0
}
catch {
  exit 0
}
