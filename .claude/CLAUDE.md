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

### MCP

`claude mcp` lee `.mcp.json` raiz — no duplicar.

### Seguridad on-chain

- NUNCA hardcodear private keys o mnemonics
- USDC: exact approval (NUNCA unlimited)
- on-chain results: verificar contra bloque vs optimista

<!-- claude-skill-sync:begin -->
<!-- claude-skill-sync:end -->