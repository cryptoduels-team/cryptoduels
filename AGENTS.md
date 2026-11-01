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

## Búsqueda y exploración

- Búsqueda textual: primero `tgrep` (índice en `.tgrep/`; medido 27-36 ms). `rg` sigue permitido para
  rutas ocultas o ignoradas y cuando no hay servidor de tgrep (medido 38-42 ms); `git grep` para "qué está
  rastreado por git". **`grep -r` recursivo lo bloquea `hooks-guard`** (medido 29 545 ms en este árbol): no es
  un problema de estilo, es un recorrido de `node_modules`, `.git` y `.next`.
- Preguntas estructurales (quién llama a qué, radio de impacto): `codegraph`.

## Invariantes no inferibles

- **Un package manager**: `pnpm` 12.5.1. `npm install` ignora `pnpm-workspace.yaml` y deja un
  `node_modules` que ningún gate valida. Herramientas puntuales: `pnpm dlx`, nunca `npx`.
- **Un runtime**: Node 24 (`pnpm env`). Requisitos en `README.md`.
- **USDC (6 decimales)**: `parseUnits(valor, 6)`. `approve` exacta, nunca `MaxUint256`.
- **Contratos**: UUPS obligatorio — `TransparentProxy` + OZ v5 está roto en Ronin. `initialize()`,
  no constructor. `withdraw()` y `cancelDuel()` no se pausan nunca. `inDuel` impide dos duelos a la vez.
- **Gas en Ronin**: siempre `provider.getFeeData()`; floor de prioridad 20 gwei. Nunca hardcodear gas.
- **Direcciones y chain IDs**: fuente única `packages/shared/src/constants/addresses.ts`
  (espejo tipado en `apps/web/src/contracts/addresses.ts`). No las copies aquí ni en otros docs.
- **Todo movimiento de fondos** emite log estructurado con `action`, `playerId`, `amount`, `txHash`,
  `timestamp`.
- **Uploads**: validar por magic bytes, nunca por extensión de archivo.
- **BigInt nunca viaja como número por JSON**: serialízalo a `string` en el borde (WS y API) y parsea al entrar.
- **Frontend**: React Compiler activo (nada de `useMemo`/`useCallback`); cero hex literals, todo por
  token `@theme`; `min-h-[100dvh]`, no `h-screen`; redirects validados contra allow-list.
- **`packages/shared`**: solo tipos, constantes, schemas zod y state machines compartidas. Sin lógica
  de dominio ni dependencias que sirvan a una sola app.

## Garantías deterministas (no son conocimiento: ya están aplicadas)

- Los lockfiles los escribe solo `pnpm install`. `hooks-guard` bloquea su edición manual y CI valida
  con `--frozen-lockfile`.
- Secretos, paths protegidos y push a `main`: `hooks-guard` deniega en duro.
- Mapa completo de gates y hooks: `docs/HOOKS-INVENTORY.md`. Si una regla no admite excepciones y hoy
  solo vive en prosa, pide un hook en vez de repetirla aquí.

## Dónde vive el resto (no lo dupliques en este archivo)

- Procedimientos (deploy, review, seguridad, testing): `.pi/skills/<nombre>/SKILL.md`.
  Índice para delegadores: `.atl/skill-registry.md`.
- Reglas de calidad por dominio (REQUIRE/REJECT): `GGA-rules.md` + `rules/`.
- Arquitectura y constituciones: `docs/constitutions/`, `docs/product/ARCHITECTURE.md`.
- Seguridad: `docs/security/threat-model.md`. Operación: `docs/runbooks/`.
- Zonas del monorepo: `apps/web`, `apps/worker`, `contracts`, `packages/shared`.

## Cuándo parar y preguntar

| Situación | Acción |
|---|---|
| Irreversible: deploy a mainnet, transfer de ownership, migración de datos, force push | Confirmación humana explícita antes de ejecutar |
| Secreto, path protegido o push a `main` | `hooks-guard` deniega; no se negocia ni se rodea |
| Requisito ambiguo o decisión de producto | Una pregunta concreta, luego parar |
| Problema mayor fuera de alcance en un archivo que tocas | Reportar con coste estimado; no arreglarlo en silencio |