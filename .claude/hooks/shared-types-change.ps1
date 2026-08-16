# Shared Types Change — PostToolUse Write|Edit
# Warns when files in packages/shared/ are edited

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $filePath = $callInput.tool_input.filePath -as [string]

  if (-not $filePath) {
    exit 0
  }

  $path = $filePath -replace '\\', '/'

  if ($path -match '(?i)/packages/shared/') {
    $ext = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
    $isTypeOnly = $ext -in @('.ts', '.d.ts')

    if ($isTypeOnly) {
      @{
        hookSpecificOutput = @{
          hookEventName    = "PostToolUse"
          permissionDecision = "allow"
          permissionDecisionReason = "Nota: $filePath en packages/shared/ — recordar: solo tipos y constantes, sin logica de negocio"
        }
      } | ConvertTo-Json -Depth 5
    }
    else {
      @{
        hookSpecificOutput = @{
          hookEventName    = "PostToolUse"
          permissionDecision = "allow"
          permissionDecisionReason = "Warning: $filePath en packages/shared/ — packages/shared NO debe tener dependencias de runtime ni logica de negocio"
        }
      } | ConvertTo-Json -Depth 5
    }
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