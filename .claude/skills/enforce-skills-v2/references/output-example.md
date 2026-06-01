# Ejemplo de output esperado del pipeline

Referencia para `enforce-skills-v2/SKILL.md`. Muestra como deberia verse la consola al ejecutar el pipeline para una tarea concreta (deposit flow USDC).

```
━━━ Paso 0/15: Verificar rama git ━━━
[GIT] Rama actual: feature/deposit-flow ✓ (no es main)

━━━ Paso 1/15: Parsear tarea ━━━
Descripcion: Implementar deposit flow USDC en frontend
Archivos inferidos: apps/web/src/wallet/**, apps/web/src/shared/**
Conceptos: USDC, deposit, approve, Wagmi, wallet

━━━ Paso 2/15: Inventario de skills ━━━
Leyendo AGENTS.md para match de triggers + archivos...

[MATCH] frontend-web3         — trigger: "USDC deposit/withdraw"
[MATCH] usdc-erc20-approval   — trigger: "approve USDC, deposit flow"
[MATCH] shadcn-ui             — archivo: apps/web/src/components/**
[MATCH] tailwind-v4-shadcn    — archivo: apps/web/**
[MATCH] next-best-practices   — trigger: "Next.js App Router"

Skills detectadas: 8 | Descartadas: 84 (no matchean — usar --verbose-skills para detalle)

━━━ Paso 3/15: Clasificar y leer Core ━━━
Core (lectura completa ahora):
[READ] frontend-web3          — tier Core: toca libreria con version pinned (Wagmi v2) + archivo principal
[READ] usdc-erc20-approval    — tier Core: libreria pinned (viem/Wagmi) + trigger directo

Soporte (deep-read pendiente):
  shadcn-ui, tailwind-v4-shadcn, next-best-practices, clean-code...

━━━ Paso 4/15: Buscar contexto Engram ━━━
[ENGRAM] mem_context → 3 observaciones recientes
[ENGRAM] mem_search("sdd/deposit-flow") → no encontrado
[ENGRAM] mem_search("deposit USDC") → 1 resultado (id: 847)
[ENGRAM] mem_get_observation(847) → decision previa sobre approval flow

━━━ Paso 5/15: Compilar y presentar Brief ━━━
... (brief con tablas Core/Soporte, reglas obligatorias, anti-patrones, contexto Engram)
[SENIOR] Filtro senior aplicado al plan: ✓ (¿Apple/MS/Google validaria?)
```

Por defecto se imprimen solo los `[MATCH]`. Para listar TODOS los skills evaluados (`[MATCH]` y `[SKIP]`), invocar con `--verbose-skills`.
