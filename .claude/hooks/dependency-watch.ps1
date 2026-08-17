# Dependency Watch — PostToolUse Write|Edit
# Warns when package.json is modified, shows dependency count

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $filePath = $callInput.tool_input.filePath -as [string]
  $content = $callInput.tool_input.content -as [string]

  if (-not $filePath) {
    exit 0
  }

  $path = $filePath -replace '\\', '/'

  if ($path -match '(?i)/package\.json$') {
    $depCount = 0

    if ($content) {
      try {
        $pkgData = $content | ConvertFrom-Json -ErrorAction Stop
        if ($pkgData.dependencies) {
          $depCount += $pkgData.dependencies.PSObject.Properties.Count
        }
        if ($pkgData.devDependencies) {
          $depCount += $pkgData.devDependencies.PSObject.Properties.Count
        }
        if ($pkgData.peerDependencies) {
          $depCount += $pkgData.peerDependencies.PSObject.Properties.Count
        }
        if ($pkgData.optionalDependencies) {
          $depCount += $pkgData.optionalDependencies.PSObject.Properties.Count
        }
      }
      catch {
        # Can't parse — count lines with dependencies
        $depCount = ($content | Select-String -Pattern '\s+"[^"]+"\s*:\s*"').Count
      }
    }
    elseif (Test-Path $filePath) {
      try {
        $pkgData = Get-Content $filePath -Raw | ConvertFrom-Json -ErrorAction Stop
        if ($pkgData.dependencies) {
          $depCount += $pkgData.dependencies.PSObject.Properties.Count
        }
        if ($pkgData.devDependencies) {
          $depCount += $pkgData.devDependencies.PSObject.Properties.Count
        }
      }
      catch {
        $depCount = -1
      }
    }

    $depMsg = if ($depCount -ge 0) { " $depCount dependencias en total" } else { "" }
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
        permissionDecision = "allow"
        permissionDecisionReason = ("Warning: package.json modificado — $depCount dependencias" + $depMsg)
      }
    } | ConvertTo-Json -Depth 5
  }
  else {
    @{
      hookSpecificOutput = @{
        hookEventName    = "PostToolUse"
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