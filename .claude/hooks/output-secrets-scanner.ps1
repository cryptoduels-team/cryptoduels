# Output Secrets Scanner - PostToolUse Bash
# Warns when command output contains API keys, private keys, JWTs, or AWS access keys
# Reads the command output from tool_response (the PostToolUse stdin field for Bash tool output)

$RULES = @(
  @{ Pattern = [regex]'sk-[a-zA-Z0-9]{32,}';                          Reason = "Posible API key de OpenAI detectada en output. Nunca imprimir API keys." },
  @{ Pattern = [regex]'sk-ant-[a-zA-Z0-9]{32,}';                      Reason = "Posible API key de Anthropic detectada en output. Nunca imprimir API keys." },
  @{ Pattern = [regex]'AKIA[0-9A-Z]{16}';                             Reason = "Posible AWS Access Key detectada en output. Nunca imprimir credenciales AWS." },
  @{ Pattern = [regex]'ghp_[a-zA-Z0-9]{36}';                          Reason = "Posible GitHub token detectado en output. Nunca imprimir tokens GitHub." },
  @{ Pattern = [regex]'0x[0-9a-fA-F]{64}';                            Reason = "Posible private key detectada en output. Nunca imprimir claves privadas." },
  @{ Pattern = [regex]'eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+'; Reason = "Posible JWT token detectado en output. Nunca imprimir JWTs." }
)

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop

  # PostToolUse carries the executed tool output under tool_response
  $output = $null
  if ($callInput.tool_response) {
    # tool_response for Bash is an object with the tool's output; stringify defensively
    if ($callInput.tool_response -is [System.Management.Automation.PSCustomObject]) {
      if ($callInput.tool_response.output) {
        $output = $callInput.tool_response.output -as [string]
      } elseif ($callInput.tool_response.stdout) {
        $output = $callInput.tool_response.stdout -as [string]
      }
    } else {
      $output = $callInput.tool_response -as [string]
    }
  }
  # Fallback: some versions may surface it under result/output directly
  if (-not $output -and $callInput.tool_result) {
    $output = $callInput.tool_result -as [string]
  }
  if (-not $output) {
    exit 0
  }

  foreach ($rule in $RULES) {
    if ($output -match $rule.Pattern) {
      @{
        hookSpecificOutput = @{
          hookEventName = "PostToolUse"
          hookNotice    = $rule.Reason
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