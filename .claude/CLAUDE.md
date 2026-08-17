# CryptoDuels

@AGENTS.md
@GGA-rules.md

## Claude Code

### Comandos útiles

- `pnpm type-check` - verificación tipos (tras cambios TS/TSX/SOL)
- `pnpm verify-skills` - verifica compliance skills contra codebase
- `pnpm verify-skills --check-only <skill>` - solo score, sin cambios

### Skills

`.opencode/skills/` es fuente de verdad. Versión de Claude Code en `.claude/skills/` se genera automáticamente:

```bash
node .opencode/skills/skill-sync/assets/claude-sync.mjs
```

Correr tras crear/modificar cualquier skill en `.opencode/skills/`.

### Hooks (PostToolUse / PreToolUse)

Claude Code ejecuta hooks automaticos tras cada herramienta. Scripts en `.claude/hooks/`:

**PreToolUse (bloquean antes de ejecutar):**
- `destructive-command-guard.ps1` — bloquea rm -rf, force-push, eval, DROP TABLE
- `secrets-guard.ps1` — bloquea private keys, API keys, tokens en codigo
- `file-guard.ps1` — bloquea escritura a .env, node_modules, dist, etc.
- `git-conventions-guard.ps1` — valida conventional commits, bloquea npm/yarn
- `solidity-guard.ps1` — bloquea Math.random(), approval unlimited, block.timestamp como random

**PostToolUse (despues de ejecutar):**
- `format-on-save.ps1` — auto-formatea con biome/solhint
- `solidity-compile-check.ps1` — compila .sol tras editar
- `code-hygiene.ps1` — bloquea >400 lineas, console.log, TODO sin issue
- `shared-types-change.ps1` — warning al editar packages/shared/
- `design-tokens.ps1` — warning por hex colors y terminologia casino
- `auto-test-runner.ps1` — corre tests del archivo editado
- `dependency-watch.ps1` — warning al editar package.json

### MCP

`claude mcp` lee `.mcp.json` raiz — no duplicar.

### Seguridad on-chain

- NUNCA hardcodear private keys o mnemonics
- USDC: exact approval (NUNCA unlimited)
- on-chain results: verificar contra bloque vs optimista

@skills/CATALOG.md

