# AGENTS.md

Monorepo P2P de duelos con USDC sobre Ronin (L2, OP Stack). Terminología de dominio: `CONTEXT.md`
(normativo). Producto: `docs/product/SPEC.md`. Decisiones: `docs/adr/`. Índice documental: `docs/README.md`.

## Verificación — qué cuenta como terminado

- Gate completo antes de declarar terminado: `pnpm ci:local`
- Loop corto mientras trabajas: `pnpm lint` → `pnpm type-check` → tests del paquete tocado
- Un paquete: `pnpm --filter web test:run` · `pnpm --filter worker test:run` · `pnpm --filter contracts test`
- Un archivo: `pnpm --filter worker exec vitest run <ruta>`
- Contratos, si tocas storage o ABI: `pnpm --filter contracts storage:check` y `pnpm check:abi-parity`
- Estilo: `pnpm lint:fix` (Biome). El formato no se discute en prosa ni en el PR: no es trabajo del agente.

## Invariantes que ningún gate cubre

- **Direcciones y chain IDs**: fuente única `packages/shared/src/constants/addresses.ts`
  (espejo tipado en `apps/web/src/contracts/addresses.ts`). No copiar a otros docs ni a skills.
- **`packages/shared`**: solo tipos, constantes, schemas zod y state machines compartidas.
  Sin lógica de dominio ni dependencias que sirvan a una sola app (ADR-0030).
- **Ponytail**: el cambio más pequeño que resuelve el problema completo. Las reglas de
  ingeniería (simplicidad, módulos, librerías maduras, patrones probados) viven en
  `docs/product/CONVENTIONS.md` y `GGA-rules.md` + `rules/`; los gates las aplican.

## Cuándo parar y preguntar

| Situación | Acción |
|---|---|
| Irreversible: deploy a mainnet, transfer de ownership, migración de datos, force push | Confirmación humana explícita antes de ejecutar |
| Requisito ambiguo o decisión de producto | Una pregunta concreta, luego parar |
| Problema mayor fuera de alcance en un archivo que tocas | Reportar con coste estimado; no arreglarlo en silencio |

Todo lo demás lo aplica un gate: `hooks-guard` (secrets, paths, push, lockfiles, búsqueda),
GGA pre-commit (`GGA-rules.md` + `rules/`), F3-G7, DRY. Mapa completo: `docs/HOOKS-INVENTORY.md`.
Si una regla no admite excepciones y hoy solo vive en prosa, pide un hook en vez de repetirla aquí.
