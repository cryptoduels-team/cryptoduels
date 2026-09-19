# Coverage Claims — CryptoDuels

> Portado del skill MIT `cloudflare/security-audit-skill` (commit `c1c8a8c1`), sección
> *Deterministic coverage ledger*. Se porta el **concepto**, no la maquinaria: el upstream codifica
> un `coverage_id` con percent-encoding RFC 3986 y lo valida con un `.cjs` que se niega a leer en
> Windows (`O_NOFOLLOW`/`O_NONBLOCK`). Aquí la afirmación de cobertura es una tabla markdown, sin
> dependencia de validador.
>
> **Cuándo usar:** Fase 1 (al planificar el barrido), al cerrar cada fase, y antes de escribir
> cualquier afirmación de cobertura en el reporte o en `docs/product/SECURITY.md`.

## La regla

**El ledger de cobertura *es* la afirmación de cobertura.**

Un resumen de arquitectura, un número de agentes, un exit code de herramienta o la frase
"auth revisado" **no** son evidencia de cobertura. Lo que no se examinó se declara
explícitamente como no examinado; una cobertura implícita es una cobertura inexistente.

## Por qué existe

La tabla *Coverage targets por skill domain* de `SKILL.md` se mide por **exit code** de herramienta
(`slither --fail-high exit 0`, `aderyn exit code`, `forge coverage`). Eso acredita que la
herramienta **corrió**, no qué **superficie** se miró. La diferencia importa: Slither puede salir 0
sin haber tocado nunca el handler de WebSocket.

Además, la *Gap analysis* de `SKILL.md` cierra puntos como "Cubierto" o "GAP" a nivel de tema. Sin
unidad de cobertura, esos estados son una opinión, no un hecho verificable.

## Unidad de cobertura

Una unidad es una combinación material de:

| Dimensión | Qué es | Ejemplo |
|---|---|---|
| **Surface** | punto de entrada, con su identidad de fuente | `apps/worker/src/ws/handlers.ts#handleDuelChoose` |
| **Boundary** | frontera de confianza cruzada | `browser↔worker WS` |
| **Subsystem** | paquete o subsistema dueño | `apps/worker` |
| **Attack class** | clase de ataque aplicable | `blockchain-game-security#WS-1..14` |
| **Lifecycle** (opcional) | fase del ciclo de vida, si es material | `withdraw`, `recovery`, `cancel` |

Reglas de identidad:

- Usa la **misma referencia canónica** para el mismo objeto de fuente entre corridas, aunque su
  etiqueta legible cambie. Las referencias se derivan de la fuente, no se inventan.
- **No** incluyas número de línea, fecha ni severidad en la referencia.
- Una frontera o clase de ataque no aplicable se registra como `not_applicable` **con el hecho de
  fuente que la excluye**, no se omite en silencio.
- Admite duplicados **solo** si son la misma tupla semántica; dos referencias distintas para la
  misma tupla es una colisión de identidad — no se fusiona ni se sobrescribe en silencio.

## Estados

| Estado | Quién la posee | Evidencia requerida |
|---|---|---|
| `planned` | nadie (sin asignar) | vacía |
| `in_progress` | dueño canónico | vacía (aún) |
| `covered` | dueño canónico | **paths revisados + checks, ambos no vacíos** |
| `candidate` | dueño canónico | paths + checks no vacíos, **y** fingerprint del root cause |
| `blocked` | dueño canónico | evidencia parcial + **el bloqueador nombrado** |
| `deferred` | nadie | razón de parada nombrada |
| `out_of_scope` | nadie | razón nombrada (queda visible para una corrida futura) |
| `not_applicable` | nadie | hecho de fuente que la excluye |

**Qué cuenta como evidencia:**

- Los `reviewed_paths` de la unidad son exactamente la **unión** de los paths de sus checks.
- Un check de solo fuente se registra sin artefacto.
- Un check local necesita un artefacto regular, y solo cuenta si lo promueve código
  **confiable del padre**; el scratch, los symlinks, los ficheros especiales y los artefactos de
  otro dueño **no** son evidencia.
- Una unidad cierra **solo** desde los paths y checks de un resultado estructurado. No se cierra
  con prosa.

## Corridas sucesivas

- Las corridas son **aditivas**: usa el ledger y los hallazgos previos para apuntar a los huecos.
- Revalida el **código cambiado**; no trates trabajo obsoleto o sin resolver como cubierto.
- Un estado terminal previo del **mismo código** sigue visible en el ledger actual, pero no se
  re-reporta como hallazgo nuevo ni se usa como ejemplo que ancle la caza.
- Prioriza: código cambiado → rutas de ciclo de vida importantes → conflictos exactos.

## Formato mínimo

Tabla markdown en el reporte de auditoría (o en `docs/product/SECURITY.md`):

```markdown
| Surface | Boundary | Subsystem | Attack class | Estado | Revisado | Evidencia |
|---|---|---|---|---|---|---|
| `apps/worker/src/ws/handlers.ts#handleDuelChoose` | `browser↔worker WS` | `apps/worker` | `WS-1..14` | covered | `handlers.ts`, `schemas.ts` | `pnpm --filter worker test` |
| `contracts/src/CryptoDuelsVault.sol#withdrawFees` | `user↔contracts` | `contracts` | `SC-1..10` | candidate | `CryptoDuelsVault.sol` | `forge test` + fingerprint `vault/withdrawFees/owner-check-omitted` |
| `apps/web/src/proxy.ts#csp` | `browser↔Next` | `apps/web` | `CSP-1..19` | blocked | `proxy.ts` | bloqueado: falta el valor real de `report-uri` en Vercel |
```

Y el cierre explícito:

```markdown
**No examinado en esta corrida:** <lista de unidades `planned`/`deferred`/`out_of_scope`, con el motivo>
```

## Relación con lo que ya existe

| Ya existe | Relación |
|---|---|
| *Coverage targets por skill domain* (`SKILL.md`) | Se **mantiene**: mide herramientas. Es un eje distinto del ledger, que mide superficies |
| *Gap analysis* (`SKILL.md`) | Sus estados deben poder derivarse del ledger; un "Cubierto" sin unidad es una opinión |
| `threat-model` (6 fronteras) | Es la fuente de la dimensión **Boundary**; el ledger no redefine fronteras |
| `rules.yaml` / `verify-skills` | Verifican claims de **stack** contra el código. El ledger es una afirmación de **cobertura**, no de stack: no se duplica como regla |
