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

## Seguridad — prioridad OWASP dual (PER)

Dos referencias 2026: **OWASP Top 10:2025** (riesgos de aplicación) y **OWASP Subtractive
Security Top 10** (Incubator) — <https://github.com/OWASP/OWASP-Subtractive-Hardening-Top-10>.

El orden de decisión es siempre el mismo, de arriba abajo: **borrado arquitectónico** (quitar
la ruta de ataque: exposición sobrante, protocolos sin uso, cuentas dormidas, privilegios de
más, confianzas superfluas) → **restricción arquitectónica** (si no se puede borrar, que el
diseño lo haga imposible) → **monitorización** (red para los residuales, nunca el primer
recurso). Eso es el **PER (Path Erasure Rate)**: cuántas rutas de ataque elimina una decisión.

- **Cada ADR evalúa PER**: qué ruta borra o restringe y qué residual queda, con su
  monitorización. Campo obligatorio del template: `docs/templates/adr.md`.
- **Una alerta no sustituye un borrado**: monitorizar un privilegio que sobra es deuda, no control.
- **Nunca borra una invariante**: las de arriba y `docs/product/CONVENTIONS.md` mandan; si el
  borrado las rompe, no se hace.

## Política de corrección (determinista siempre)

Ante un error o defecto, la escalera canónica de
`.pi/skills/enterprise-review/references/permanencia.md` (4 preguntas, 5 salidas,
parando en la primera que sirva): **rediseño** → **lint/tipo** → **verificación
ejecutable** (incluye hooks y gates) → **regla escrita** (ADR — salida legítima, no
deuda) → **revisión humana**.

Detalle práctico de 3 pasos para el día a día:

1. **Rediseño** que haga el error imposible (tipo, schema zod, state machine, capa).
2. **Regla mecánica** (verificación ejecutable): Biome en `error`, `scripts/check-*.mjs`
   con su propio test, o hook en `scripts/hooks/` cuando debe atraparse antes del
   commit o del push.
3. **Escrito** (regla escrita): ADR (con su sección PER, verificada por
   `scripts/check-adr-per.mjs`) + la skill del área; `docs/escaped-defects.md` si
   escapó a producción.

Tras aplicar, **escribir la violación real y verificar que el gate dispara** (`pnpm lint`,
`pnpm ci:local`, el hook rechazando el commit de prueba). Un gate que nunca se ha visto
fallar no cuenta.

Si ninguna salida computable sirve y el criterio queda en una decisión de producto, es
revisión humana: senior gate o judgment-day, con la decisión registrada (fila del ledger
R4-K o ADR). `docs/escaped-defects.md` solo cuando el defecto ya escapó a producción.
Nunca prosa suelta como solución.

## Cuándo parar y preguntar

| Situación | Acción |
|---|---|
| Irreversible: deploy a mainnet, transfer de ownership, migración de datos, force push | Confirmación humana explícita antes de ejecutar |
| Requisito ambiguo o decisión de producto | Una pregunta concreta, luego parar |
| Problema mayor fuera de alcance en un archivo que tocas | Reportar con coste estimado; no arreglarlo en silencio |

Todo lo demás lo aplica un gate: `hooks-guard` (secrets, paths, push, lockfiles, búsqueda),
GGA pre-commit (`GGA-rules.md` + `rules/`), F3-G7, DRY. Mapa completo: `docs/HOOKS-INVENTORY.md`.
Si una regla no admite excepciones y hoy solo vive en prosa, pide un hook en vez de repetirla aquí.
