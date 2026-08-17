# Output Secrets Scanner — PostToolUse Bash
# Warns when command output contains API keys, private keys, JWTs, or AWS access keys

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

  # PostToolUse may provide output in tool_result or output field
  $output = $null
  if ($callInput.tool_result) {
    $output = $callInput.tool_result -as [string]
  } elseif ($callInput.output) {
    $output = $callInput.output -as [string]
  } elseif ($callInput.command_output) {
    $output = $callInput.command_output -as [string]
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
