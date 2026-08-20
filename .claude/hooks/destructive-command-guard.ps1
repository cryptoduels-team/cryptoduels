# Destructive Command Guard - PreToolUse Bash
# Blocks rm -rf /, git push --force to main/master, git reset --hard, fork bombs, npm publish, eval/dangerous patterns
# Aligned with .opencode/plugins/hooks-bridge/hooks/destructive-command-guard.ts

try {
  $callInput = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
  $command = $callInput.tool_input.command -as [string]

  if (-not $command) {
    exit 0
  }

  $denies = @(
    # 1. Root deletion: rm -rf /, rm -rf ~, rm -rf /*
    @{ Pattern = [regex]'\brm\s+-rf?\s+(?:\/|\/~?|\/\*|~(?:\s|$))'; Reason = "Bloqueado: borrado de raiz detectado (rm -rf /)" },
    # 2. Force push to main/master (anchored, bounded by separators, complete ref segment)
    @{ Pattern = [regex]'^(?=[^;&|]*--force)git\s+push\b[^;&|]*(?:(?<=origin\/)|(?<![\w/]))(?:main|master)(?![\w-])'; Reason = "Bloqueado: force push a main/master detectado - usa branch de feature y PR" },
    # 3. Hard reset on main/master
    @{ Pattern = [regex]'^git\s+reset\s+--hard\b[^;&|]*(?:(?<=origin\/)|(?<![\w/]))(?:main|master)(?![\w-])'; Reason = "Bloqueado: git reset --hard en main/master detectado - usa revert" },
    # 4. Fork bombs
    @{ Pattern = [regex]':\(\s*\)\s*\{[^}]*:[|&][^}]*\};?\s*:'; Reason = "Bloqueado: fork bomb detectado" },
    # 5. npm publish without --dry-run
    @{ Pattern = [regex]'^npm\s+publish\b(?!.*--dry-run\b)'; Reason = "Bloqueado: npm publish sin --dry-run (irreversible)" },
    # 6. node -e with destructive modules
    @{ Pattern = [regex]'node\s+-[eep].*\b(?:rmSync|execSync|spawnSync|child_process)\b'; Reason = "Bloqueado: node -e con child_process/rmSync puede borrar archivos en silencio" },
    # 7. DROP TABLE in inline SQL
    @{ Pattern = [regex]'\bDROP\s+TABLE\s+\w+'; Reason = "Bloqueado: DROP TABLE detectado en SQL inline - usa migraciones" },
    # 8. sh -c with destructive operations
    @{ Pattern = [regex]'sh\s+-c\s+["''].*\b(?:rm\s+-rf|dd\s+if=|mkfs\.|>\/dev\/sda|of=\/dev\/sda)\b'; Reason = "Bloqueado: comando destructivo en sh -c (borrado de disco)" },
    # 9. python -c with destructive modules
    @{ Pattern = [regex]'python\s+-c\s+["''].*\b(?:os\.(?:remove|unlink)|shutil\.rmtree|subprocess\s*(?:\.run|\.call|\.Popen))\b'; Reason = "Bloqueado: python -c con os.remove/shutil.rmtree puede borrar archivos en silencio" },
    # 10. ruby -e with destructive operations
    @{ Pattern = [regex]'ruby\s+-[eep]\s+["''].*\b(?:File\s*\.\s*(?:delete|unlink)|FileUtils\s*\.\s*rm_rf|system\s*\()'; Reason = "Bloqueado: ruby -e con File.delete/FileUtils.rm_rf detectado" },
    # 11. Node fs: rmdirSync, unlinkSync, renameSync
    @{ Pattern = [regex]'\b(?:fs\.)?(?:rmdirSync|unlinkSync|renameSync)\s*\('; Reason = "Bloqueado: mutacion sincronica del filesystem detectada" },
    # 12. writeFileSync targeting .env
    @{ Pattern = [regex]'writeFileSync.*\.env'; Reason = "Bloqueado: writeFileSync a archivo .env detectado" },
    # 13. os.unlink, pathlib unlink
    @{ Pattern = [regex]'(?:os\.unlink|pathlib.*\.unlink)\s*\('; Reason = "Bloqueado: eliminacion de archivo via os.unlink/pathlib" },
    # 14. os.system, os.popen
    @{ Pattern = [regex]'(?:os\.system|os\.popen)\s*\('; Reason = "Bloqueado: ejecucion shell via os.system/os.popen" },
    # 15. File::Path::rmtree (Perl)
    @{ Pattern = [regex]'File::Path\s*::\s*rmtree\s*\('; Reason = "Bloqueado: eliminacion recursiva Perl detectada" },
    # 16. eval() (JS/TS/PHP)
    @{ Pattern = [regex]'\beval\s*\('; Reason = "Bloqueado: eval() ejecuta codigo dinamico" },
    # 17. Function constructor
    @{ Pattern = [regex]'\bnew\s+Function\s*\('; Reason = "Bloqueado: new Function() ejecuta codigo dinamico (RCE)" },
    # 18. bash -c / dash -c with destructive ops
    @{ Pattern = [regex]'\b(?:bash|dash)\s+-c\s+["''].*\b(?:rm\s+-rf|dd\s+if=|mkfs\.|>\/dev\/sda)\b'; Reason = "Bloqueado: bash -c con borrado de disco detectado" }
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
  exit 0
}