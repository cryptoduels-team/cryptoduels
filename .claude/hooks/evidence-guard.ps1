# Evidence Guard - PostToolUse Bash
# Records test/build command executions to .claude/evidence.json for audit trail

$EVIDENCE_FILE = Join-Path (Join-Path $PSScriptRoot '..') 'evidence.json'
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
  $entries = [System.Collections.Generic.List[PSCustomObject]]::new()
  if (Test-Path $EVIDENCE_FILE) {
    try {
      $raw = Get-Content $EVIDENCE_FILE -Raw -ErrorAction Stop
      $parsed = $raw | ConvertFrom-Json -ErrorAction Stop
      if ($parsed -is [System.Collections.IEnumerable]) {
        foreach ($e in $parsed) {
          $entries.Add($e)
        }
      } else {
        $entries.Add($parsed)
      }
    } catch {
      # fall through with empty list
    }
  }

  # Append new entry
  $newEntry = [PSCustomObject]@{
    command   = $command
    timestamp = (Get-Date).ToString('o')
  }
  $entries.Add($newEntry)

  # Trim to MAX_ENTRIES (keep last N) - convert back to array
  $entryArray = @()
  if ($entries.Count -gt $MAX_ENTRIES) {
    for ($i = $entries.Count - $MAX_ENTRIES; $i -lt $entries.Count; $i++) {
      $entryArray += $entries[$i]
    }
  } else {
    foreach ($e in $entries) {
      $entryArray += $e
    }
  }

  # Write back as UTF-8 WITHOUT BOM (PS 5.1 Set-Content -Encoding UTF8 adds BOM, which breaks JSON.parse in node)
  $json = ConvertTo-Json $entryArray -Depth 5
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($EVIDENCE_FILE, $json, $utf8NoBom)

  exit 0
}
catch {
  exit 0
}
