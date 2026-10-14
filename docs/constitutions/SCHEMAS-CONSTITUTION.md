# Schemas — Constitución del dominio

> **Status**: Active · **Versión**: 1.0 · **Última actualización**: 2026-05-05
> **Currency**: partially verified 2026-09-16. ✅ SUTs exist: schemas.ts (188 LoC, claimed 111), normalize-address.ts (13 LoC ✓). Test files exist. ❌ Not verified: property test traceability not checked against actual test files. · **Owner**: cryptoduels-team
> **Naturaleza**: invariantes permanentes de la frontera de validación web↔worker. Dos sub-componentes: `ClientMessageSchema` (Zod discriminated union de mensajes inbound) y `normalizeAddress` (canonicalizador de direcciones hex).
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro de la validación de boundary debe respetar y por la cual se le valida.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §14 (vocabulario) → §1 (las 7 reglas) → §11 (cómo verificarlas).

## 0. Identidad

La frontera de validación web↔worker es la **única superficie de confianza** entre el cliente WebSocket no autenticado y el worker autoritativo. Toda entrada cruza por dos puntos:

- `ClientMessageSchema` (en `apps/worker/src/ws/schemas.ts`) — discriminated union Zod sobre `type`. Cada mensaje WS inbound pasa por `safeParse` antes de tocar handlers de negocio. 10 schemas: `auth:siwe`, `queue:join`, `queue:leave`, `duel:choose`, `ack`, `ping`, `chess:move`, `chess:resign`, `chess:draw_offer`, `chess:draw_accept`. El `type` literal string es discriminator único; Zod hace lookup O(1) y skipea ramas irrelevantes.
- `normalizeAddress` (en `packages/shared/src/validation/normalize-address.ts`) — función pura `(0x${string}) → 0x${string}` lowercase. Es el formato canónico de keys del subsistema matchmaking (in-memory queue + futura Redis queue). Su contrato garantiza que dos representaciones del mismo address (EIP-55 checksum, all-uppercase, mixed-case) colisionan al mismo slot.

> **Decisión arquitectural deliberada** (`packages/shared/src/validation/index.ts:1-6`): los schemas Zod viven en worker, NO en `packages/shared/`. Razón: el worker es el único consumidor — el frontend NO valida server messages (modelo server-authoritative). Si un futuro frontend valida server→client, mover entonces y añadir `zod` a `packages/shared/dependencies`. Mientras, mantenerlo cerca del único caller respeta locality.

**NO calculan** ganadores, **NO firman** mensajes SIWE, **NO tocan** fondos. Son guardas de boundary: o el mensaje está bien formado y se enruta, o se rechaza con error estructurado. La autoridad recae en el handler downstream — el schema solo garantiza que la forma del payload es compatible con el contrato esperado.

> *"Worker authority + tolerant reader" es la imagen mental correcta. El cliente propone, el schema valida la forma, el handler valida la semántica. Sin schema → handler tiene que defenderse contra `unknown` cada vez. Con schema → handler trabaja con un tipo TS estricto post-discriminación.*

## 1. Las 7 propiedades no negociables

| # | Propiedad | Componente | Significado | Si falla |
|---|---|---|---|---|
| 1 | **INV-DiscriminatedRouting — Discriminación O(1) por `type`** | Schemas | Para todo `type ∈ KNOWN_TYPES` con payload conforme a su variante, `ClientMessageSchema.safeParse(input)` retorna `{success:true, data}` con el discriminador correcto. Nunca colisiona entre variantes (los `type` son string literals únicos por construcción) | Mensaje routea al handler equivocado → estado del worker corrupto, fondos en juego, players en estado inconsistente |
| 2 | **INV-NoThrowSafeParse — `safeParse` jamás lanza** | Schemas | Para todo `input: unknown` arbitrary (objetos malformados, primitives, `null`, `undefined`, prototype-pollution), `ClientMessageSchema.safeParse(input)` retorna `{success:true,data}` o `{success:false,error}`. NUNCA lanza `TypeError`, `SyntaxError` u otra excepción no-Zod | Un input malformado crashea el WS handler → conexión cae, posible reinicio del worker bajo flooding → DoS trivial |
| 3 | **INV-StripsExtraKeys — Claves extra eliminadas del output** | Schemas | Si `safeParse(input)` retorna success, `result.data` SOLO contiene las claves listadas en el schema correspondiente. Claves extra del input son strippedeadas (z.object default behavior) | Payload smuggling: cliente envía `{type:'ping', __proto__: {...}}` o `{type:'queue:join', payload:{tier:1, malicious:'x'}}` → claves extra fluyen al handler → prototype pollution o leaks |
| 4 | **INV-RejectUnknownType — `type` no listado falla** | Schemas | Si `input.type` no está en `KNOWN_TYPES`, o si `input` no es un objeto, `safeParse` retorna `{success:false}`. El handler downstream nunca recibe un mensaje con `type` desconocido | Un cliente malicioso o desactualizado envía `{type:'admin:reset'}` → si el match es laxo, el worker podría enrutarlo. Strict gate cierra esta vía |
| 5 | **INV-BoundaryConstraints — Límites inclusivos exactos** | Schemas | Constraints declarados en schemas son **inclusive en el límite válido y exclusive en el inválido**: `tier ∈ [1, 6]`, `gameType ∈ [0, 4]`, `duelId.length ∈ [1, 78]`, `signature.length ∈ [1, 256]`, `correlationId.length ∈ [1, 64]`, `timestamp > 0` (positive integer), `auth:siwe.v` int ≥ 1 (default 1, optional). Tier y gameType bounds derivan de `TIERS`/`GameType` en `packages/shared/` — no magic numbers en el test | Off-by-one en boundaries: `tier:7` aceptado → matchmaking quiebra (no existe tier 7); `gameType:5` aceptado → handler no encuentra game; `duelId.length:79` → posible buffer overflow downstream; `timestamp:0` → math con `Date.now() - 0` → garbage |
| 6 | **INV-IdempotenceLowercase — Lowercase es punto fijo** | normalize-address | Para todo input válido `x: 0x${hex40}`, `normalizeAddress(normalizeAddress(x)) === normalizeAddress(x)`. Aplicar la función dos veces no cambia el resultado | Si f no es idempotente, una clave que pasó por `normalizeAddress` una vez podría no colisionar con la misma clave que pasó dos veces → matchmaking duplica al mismo player en queue |
| 7 | **INV-CanonicalEquality — Mismo byte string sin importar casing** | normalize-address | Para todo casing alterno `c(x)` (uppercase/lowercase/mixed/checksum) sobre los 40 nibbles hex de un address válido, `normalizeAddress(c(x)) === x.toLowerCase()`. Todas las representaciones colisionan al mismo lowercase canónico | Player A se conecta con address EIP-55 checksum (`0xAbc...`), player A reconecta con all-lowercase del mismo address. Sin canonicalización, queue los trata como dos players → self-match posible |

## 2. Flujo conceptual en 4 fases

```
[1] RECEIVE              ws.on('message', (raw: Buffer) => ...)
                         JSON.parse(raw.toString())   [o catch → sendError 'INVALID_JSON']

[2] VALIDATE             ClientMessageSchema.safeParse(parsed)
                         ├─ success:false → sendError(ws, 'INVALID_MESSAGE') + return
                         └─ success:true  → result.data tipado por discriminator

[3] ROUTE                switch (result.data.type) {
                           case 'auth:siwe':         handleAuth(...);
                           case 'queue:join':        handleQueueJoin(...);
                           case 'duel:choose':       handleDuelChoose(...);
                           ...
                         }

[4] CANONICALIZE         playerKey = normalizeAddress(session.address)
                         (en handlers que tocan matchmaking queue, sessions, mutex)
```

**La frontera entre fase [2] y [3] es semántica.** El schema garantiza la **forma** del payload (tier es number, choice es 'CARA' o 'CRUZ'). El handler valida la **lógica** (player tiene balance suficiente, no está ya en queue). Schema es estructural; handler es comportamental. Cruzar la barrera con un payload malformado es una violación de contrato — no se manejan ahí los errores semánticos.

### Diagrama de capas

```mermaid
flowchart LR
    Client[WS Client] -->|raw Buffer| Server[ws.Server.on message]
    Server -->|JSON.parse| Parsed{Parsed?}
    Parsed -->|throw| ErrorJson[sendError INVALID_JSON]
    Parsed -->|object| SafeParse[ClientMessageSchema.safeParse]
    SafeParse -->|success:false| ErrorMsg[sendError INVALID_MESSAGE]
    SafeParse -->|success:true| Switch{switch by type}
    Switch -->|auth:siwe| Auth[handleAuth]
    Switch -->|queue:join| Queue[handleQueueJoin]
    Switch -->|duel:choose| Choose[handleDuelChoose]
    Switch -->|chess:*| Chess[handleChess]

    Auth -->|address| Norm[normalizeAddress]
    Queue -->|address| Norm
    Choose -->|address| Norm
    Norm -->|0x lowercase| MM[matchmaking key]
    Norm -->|0x lowercase| Sessions[sessions key]
    Norm -->|0x lowercase| Mutex[player-mutex key]
```

**Lectura rápida**: izquierda = ingesta + validación de forma. Centro = enrutado por discriminador. Derecha = canonicalización antes de tocar storage. Schema y normalizeAddress son los dos guardas que aseguran que el handler trabaja con datos consistentes.

## 3. Defensa en profundidad

Las propiedades no se garantizan con una sola línea. Capas redundantes que se pisan:

| Invariante | Capa 1 | Capa 2 | Capa 3 |
|---|---|---|---|
| DiscriminatedRouting (#1) | `z.discriminatedUnion('type', [...])` — Zod hace lookup O(1) por discriminator | TypeScript `z.infer<typeof ClientMessageSchema>` produce union con `type` narrowing — `switch` exhaustivo en handler | `ValidatedClientMessage` se consume en `apps/worker/src/ws/handlers.ts:153` (switch sobre `msg.type` cubre los 10 casos; default branch envía `UNKNOWN_MESSAGE_TYPE` error). Refactor futuro: añadir `assertNever(msg)` en default para exhaustividad estática |
| NoThrowSafeParse (#2) | `safeParse(input)` por contrato Zod nunca lanza ZodError — wrapping interno catchea | Test property con `fc.anything()` cubre primitives, arrays, null, undefined, objetos malformados | Boundary handler en `ws/server.ts` envuelve también con try/catch de JSON.parse; doble red |
| StripsExtraKeys (#3) | `z.object({...})` por defecto es `strict:'strip'` (Zod 4 default) — claves extra desaparecen del output | Tipos TS inferidos NO incluyen las claves extra; handler no las puede acceder por construcción | Property test verifica `Object.hasOwn(result.data, extraKey) === false` (stricter que `in` — evita falsos positivos por prototype chain como `__proto__` o `toString` que `fc.string()` puede generar) |
| RejectUnknownType (#4) | `discriminatedUnion` exige match exacto del literal `type`; cualquier otro valor → `success:false` | El catch del switch en handler no tiene `default:` que acepte unknown — sería type error en TS | Property test con `type` randomized strings verifica que solo los 10 conocidos passan |
| BoundaryConstraints (#5) | Constraints explícitos: `.int().min(1).max(6)` para tier, `.min(1).max(78)` para length, etc. Magic numbers en schemas.ts (algunos con comentario inline: `duelId.max(78) // uint256 as decimal string`, `move // UCI or SAN notation`, `fen // FEN string`) | Property test deriva tier/gameType bounds de `TIERS`/`GameType` en `packages/shared/` — drift en shared rompe el test antes que el SUT mute en producción | Property test con `fc.integer({min:..., max:...})` cubre boundary inclusive (1, 6, 0, 4, 78, 256, 64) y outside (0, 7, -1, 5, 79, 257, 65) |
| IdempotenceLowercase (#6) | `String.prototype.toLowerCase()` es idempotente por spec ECMA-262 | TypeScript template literal `0x${string}` enforza que el resultado mantiene el prefijo `0x` | Property test `f(f(x)) === f(x)` con `numRuns: 50` cubre el espacio combinatorio |
| CanonicalEquality (#7) | `toLowerCase()` mapea uppercase A-F a lowercase a-f deterministically | Hex digits 0-9 son invariantes al casing — `'5'.toLowerCase() === '5'` | Property test con `randomCasingArb` (per-nibble booleano para uppercase) genera todas las representaciones y verifica colisión |

> *Si una capa cae por bug, la siguiente atrapa. La frontera de validación es la primera defensa contra cliente malicioso, payload smuggling, type confusion. Cualquier crack aquí compromete la confianza del handler downstream.*

## 4. Diferencia con un orquestador ad-hoc (alma del módulo)

Lo que un orquestador ad-hoc (validación inline en el handler) hace y la frontera **NO** hace:

| Validación ad-hoc | Frontera schema |
|---|---|
| `if (typeof msg.tier === 'number' && msg.tier >= 1 && msg.tier <= 6)` inline en cada handler | `QueueJoinSchema = z.object({ tier: z.number().int().min(1).max(6) })` — una vez, reusable |
| `try { JSON.parse(raw); ... } catch { ... }` mezclado con lógica de negocio | JSON.parse separado del schema; `safeParse` SOLO valida forma |
| `msg as ClientMessage` cast directo (TS lo cree) | `safeParse` retorna `{success, data?, error?}` — el cast es justified solo después del success branch |
| Campo `extra` del cliente leak al estado del worker | `z.object` strip por default — claves extra desaparecen |
| Error humano-readable en cada handler (`'Tier debe ser 1-6'`) | `z.treeifyError(error)` produce estructura uniforme; handler convierte a `error` message con código `INVALID_MESSAGE` |
| `if (msg.type === 'queue:join') { ... } else if ...` cadenas largas | `switch` exhaustivo TS-narrowed sobre `result.data.type` |
| Address `'0xAbc'` y `'0xabc'` tratados como diferentes en queue | `normalizeAddress` antes de cualquier lookup → mismo slot |
| Player mismatch entre `session.address` (mixed-case) y `queue` key (lowercase) | Una sola fuente de verdad: `normalizeAddress(session.address)` siempre |

> *Si algún feature roza la columna izquierda, se rechaza. La frontera es disciplina sobre lo que cruza al handler — no flexibilidad de implementación.*

## 5. Validación senior

**Validan (Apple / Microsoft / Google):**
- Cada propiedad de las 7 con **test property-based** que cubre el espacio (todo `type` válido + todo arbitrary `unknown` + boundaries inclusive/exclusive + casing combinations)
- `ClientMessageSchema = z.discriminatedUnion('type', [...])` — O(1) discriminación, no chain de unions
- `safeParse` SIEMPRE en boundary, nunca `.parse()` (anti-pattern data-validation-patterns §6)
- Error formatting con `z.treeifyError()` (Zod 4 preferido), no `.format()` deprecado
- `normalizeAddress` con tipo `(0x${string}) → 0x${string}` — TS template literal asegura el prefijo
- Tests viven junto al SUT (worker tests en worker, shared tests en shared)

**Rechazan sin pestañear:**
- `.parse()` en raw WS input — lanza, crashea handler bajo carga adversaria (anti-pattern crítico)
- Validación inline en cada handler — duplica reglas, drift inevitable
- `as ClientMessage` cast sin `safeParse` previo — type confusion silencioso
- `passthrough()` o `looseObject` en boundary inbound — abre payload smuggling
- `normalizeAddress` que llama `getAddress()` (checksum) en vez de `toLowerCase()` — checksum es display-only, lookup necesita lowercase
- Tests que solo cubran happy path. **La frontera vive y muere en su path malformado**
- Cualquier aproach que considere "el handler valida lo que le llega" — separar forma de comportamiento es la clave

## 6. Las 9 preguntas adversariales

Los tests deben dar respuesta concreta a estas **antes** de cualquier cambio:

1. ¿Qué pasa si el cliente envía un objeto `{}` sin campo `type`?
2. ¿Qué pasa si el cliente envía `null` como mensaje completo?
3. ¿Qué pasa si el cliente envía `{type: 'ping', __proto__: {evil: true}}`?
4. ¿Qué pasa si el cliente envía `{type: 'queue:join', payload: {tier: 7}}` (tier fuera de rango)?
5. ¿Qué pasa si el cliente envía `{type: 'queue:join', payload: {tier: 1, gameType: 5}}` (gameType fuera de rango)?
6. ¿Qué pasa si el cliente envía `{type: 'queue:join', payload: {tier: 1, malicious: 'x'}}` (claves extra)?
7. ¿Qué pasa si el cliente envía `{type: 'admin:reset'}` (tipo desconocido)?
8. ¿Qué pasa si dos clientes registran el mismo address con casing distinto (EIP-55 vs lowercase)?
9. ¿Qué pasa si un test llama `normalizeAddress(normalizeAddress(x))` — devuelve lo mismo o muta?

Si la suite de tests no tiene respuesta concreta a cada una **antes** de implementar un cambio, no es TDD del dominio ideal. (Ver §10 para preguntas que se rechazan conscientemente y §11 para el mapeo a tests concretos.)

## 7. Operacionalización

Esta constitución se traduce en código por **tres vías complementarias**:

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Property-based tests** | `fast-check` 4.7 en `schemas.property.test.ts` (5 INV-X), `normalize-address.property.test.ts` (2 INV-X) | Cada propiedad de §1 verificada contra inputs aleatorios con shrinking |
| **Tests ejemplo-based** | `schemas.test.ts` (18 tests existentes), `normalize-address.test.ts` (4 tests existentes) | Casos canónicos con nombres + boundary cases explícitos |
| **Defensa en código** | `z.discriminatedUnion`, `z.object` con strip default, `safeParse` siempre, `String.prototype.toLowerCase()` | §3, una capa por sección |

**Regla de oro**: cualquier change futuro de `schemas.ts` o `normalize-address.ts` se rechaza si rompe alguno de los siete invariantes de §1. Sin excepciones.

## 8. Referencias

- Memoria Engram: `architecture/schemas-grade-up-p2-3` (esta sesión)
- Constitución hermana: `docs/constitutions/SIWE-CONSTITUTION.md` — la auth que consume `auth:siwe` schema (mismo patrón estructural)
- Constitución hermana: `docs/constitutions/WS-SAGA-CONSTITUTION.md` — la saga que consume `queue:*` schemas
- Constitución hermana: `docs/constitutions/DUELS-CONSTITUTION.md` — el lifecycle que recibe `duel:choose` y `chess:*`
- Skill: `.pi/skills/data-validation-patterns/SKILL.md` — Zod boundary patterns
- Skill: `.pi/skills/zod-4/SKILL.md` — breaking changes v3→v4
- Skill: `.pi/skills/message-protocol-design/SKILL.md` — envelope, versioning, anti-patterns
- Skill: `.pi/skills/test-driven-development/SKILL.md` — property-based testing fundamentals
- `docs/SECURITY.md` — vectores cubiertos (payload smuggling, type confusion, DoS via malformed input)
- `docs/SPEC.md` — spec global del producto

## 9. Layers del TDD

La constitución se traduce a tests en **cuatro capas**, cada una con propósito distinto. Si una capa no existe, la otra no compensa.

| Capa | Archivo | Granularidad | Qué demuestra |
|---|---|---|---|
| **Property-based Schemas** | `schemas.property.test.ts` (5 INV-X) | observable post-`safeParse` | INV-DiscriminatedRouting, INV-NoThrowSafeParse, INV-StripsExtraKeys, INV-RejectUnknownType, INV-BoundaryConstraints |
| **Property-based Normalize** | `normalize-address.property.test.ts` (2 INV-X) | observable post-`normalizeAddress` | INV-IdempotenceLowercase, INV-CanonicalEquality |
| **Adversariales narrativos** | `schemas.test.ts` (18 tests), `normalize-address.test.ts` (4 tests) | escenario nombrado | Casos canónicos del happy path + 1 sample por error |
| **Type-level guard** | `z.infer<typeof ClientMessageSchema>` consumido como tipo en `ws/handlers.ts:153` con switch sobre los 10 casos + `default: sendError('UNKNOWN_MESSAGE_TYPE')` | compile-time + runtime | Routing imposible a un type no registrado por construcción Zod; el default branch es defensa adicional |

## 10. Properties FUERA DE SCOPE en este dominio (rechazos conscientes)

La frontera de validación **no testea** los siguientes items, no por pereza sino porque pertenecen a capas adyacentes. Si alguno aparece como gap en una review, no es bug del dominio — es un test fuera de sitio.

| # | Pregunta adversarial | Por qué fuera de scope | Dónde sí se testea |
|---|---|---|---|
| 1 | Mensaje muy grande (>1KB) llega al handler | Tamaño se enforce a nivel WS server (`maxPayload`), no en schema | `ws/server.ts` config + ws library option |
| 2 | Connection-level rate limit | Capa upstream (`security-hardening-app`), no schema | `apps/worker/src/ws/rate-limiter.ts` (futuro) |
| 3 | Mensajes server→client validados | Server-authoritative — frontend no valida (decisión `validation/index.ts:1-6`) | Out-of-scope hasta que un frontend lo necesite |
| 4 | Schema versioning **cross-version** entre clientes v1 y v2 | El boundary del campo `versionField` (int ≥ 1, default 1, optional) SÍ se cubre en `schemas.property.test.ts::INV-BoundaryConstraints::versionField`. Lo que queda fuera de scope es la **historia de migración cross-version** — eso requiere discriminator de versión adicional. `versionField` está scoped solo a `AuthMessageSchema` actualmente; los otros 9 schemas no lo usan | Future change cuando se rompa compat |
| 5 | Address inválida (no 40 hex chars) llega a normalizeAddress | Tipo TS `0x${string}` enforza prefijo en compile-time. La validación de longitud es responsabilidad del schema upstream | Schemas que aceptan address valida con regex (no en MVP) |
| 6 | normalize-address concurrente bajo race | Función pura sin side effects — no aplica concurrency | N/A |
| 7 | Mensaje firmado con SIWE pero address no canónico | SIWE skill recovera address y normaliza antes de comparar con session | `siwe.ts` + `SIWE-CONSTITUTION.md` |
| 8 | Roundtrip JSON.stringify(parse(x)) === x | El strip behavior intencionalmente PIERDE claves extra — no es invariante | N/A — feature deliberada |
| 9 | Schema match parcial con `pick`/`omit` | Zod 4 lanza si schema tiene refinements; nuestros schemas no usan pick/omit | N/A — no aplica |

> *Estos nueve rechazos no son "no testeable" — son "testeable en otro layer". Quien escribe un test de la frontera para mensajes server→client está haciéndolo mal.*

## 11. Traceability matrix

Garantía dual: cada **propiedad** de §1 tiene un test concreto que falla si se rompe, y cada **pregunta adversarial** de §6 también.

### 11.A — Propiedades del §1 → Test

| # | Propiedad | Test concreto |
|---|---|---|
| 1 | INV-DiscriminatedRouting | `schemas.property.test.ts::INV-DiscriminatedRouting` (1 prop: arbitrary valid input por cada `type` → success + data.type matches) + `schemas.test.ts::auth:siwe, queue:join, duel:choose, ack, ping` (5+) |
| 2 | INV-NoThrowSafeParse | `schemas.property.test.ts::INV-NoThrowSafeParse` (1 prop: arbitrary `unknown` → no throw, returns success/error union) + `schemas.test.ts::unknown types::null, non-object` |
| 3 | INV-StripsExtraKeys | `schemas.property.test.ts::INV-StripsExtraKeys` (1 prop: valid input + extra keys → success and extras absent in data) + `schemas.test.ts::strips unknown keys` |
| 4 | INV-RejectUnknownType | `schemas.property.test.ts::INV-RejectUnknownType` (1 prop: arbitrary string `type` ∉ KNOWN_TYPES → success:false) + `schemas.test.ts::unknown types::hack_server` |
| 5 | INV-BoundaryConstraints | `schemas.property.test.ts::INV-BoundaryConstraints` (8 it() blocks: tier ∈ [TIER_MIN..TIER_MAX], gameType ∈ [GAME_TYPE_MIN..GAME_TYPE_MAX], duelId.length ∈ [1,78], signature.length ∈ [1,256], correlationId.length ∈ [1,64], timestamp > 0, choice enum, versionField int ≥ 1 + default) + `schemas.test.ts::queue:join::tier 0/7, gameType 5` |
| 6 | INV-IdempotenceLowercase | `normalize-address.property.test.ts::INV-IdempotenceLowercase` (1 prop: f(f(x)) === f(x), numRuns 50) |
| 7 | INV-CanonicalEquality | `normalize-address.property.test.ts::INV-CanonicalEquality` (3 it() blocks: random per-nibble casing, all-upper vs all-lower, prefix+length preserved) + `normalize-address.test.ts::lowercases all-uppercase EIP-55, lowercases mixed-case checksum, preserves 0x prefix exactly` |

### 11.B — Preguntas adversariales del §6 → Test

| Q | Pregunta | Test/archivo concreto |
|---|---|---|
| 1 | Objeto `{}` sin `type` | `schemas.property.test.ts::INV-NoThrowSafeParse` (cubre el caso) + `schemas.test.ts::auth:siwe::missing payload` |
| 2 | `null` como mensaje | `schemas.property.test.ts::INV-NoThrowSafeParse` + `schemas.test.ts::unknown types::null` |
| 3 | Prototype pollution `__proto__` | `schemas.property.test.ts::INV-StripsExtraKeys` (z.object strip cubre) + `schemas.test.ts::strips unknown keys` |
| 4 | `tier:7` fuera de rango | `schemas.property.test.ts::INV-BoundaryConstraints::tier ∈ [TIER_MIN..TIER_MAX]` + `schemas.test.ts::queue:join::rejects invalid tier (7)` |
| 5 | `gameType:5` fuera de rango | `schemas.property.test.ts::INV-BoundaryConstraints::gameType ∈ [GAME_TYPE_MIN..GAME_TYPE_MAX]` + `schemas.test.ts::queue:join::rejects invalid gameType (5)` |
| 6 | Claves extra en payload | `schemas.property.test.ts::INV-StripsExtraKeys::payload-level extras are stripped across 4 host shapes (queue/auth/chess/duel)` + `schemas.test.ts::strips unknown keys` |
| 7 | Type desconocido `admin:reset` | `schemas.property.test.ts::INV-RejectUnknownType` + `schemas.test.ts::unknown types::hack_server` |
| 8 | Mismo address casing distinto | `normalize-address.property.test.ts::INV-CanonicalEquality` + `normalize-address.test.ts::mixed-case` |
| 9 | `f(f(x))` muta | `normalize-address.property.test.ts::INV-IdempotenceLowercase` |

> *Si añades una propiedad nueva (#8+) o pregunta nueva (Q10+), DEBE aparecer aquí con un test concreto antes de cerrar el PR — o aparecer en §10 como rechazo consciente con razón.*

## 12. Methodology — pinning fast-check counterexamples

Cuando una property test encuentra un counterexample (fast-check shrink output), el bug DEBE convertirse en un test determinista antes de mergear el fix:

```ts
it('REGRESSION: <bug-id> — <one-line description>', () => {
  // Inputs from the shrunk counterexample:
  const input = { type: 'queue:join', payload: { tier: 6, gameType: 4 } };
  // Same assertion that originally failed
});
```

**Por qué**: fast-check usa seeds aleatorios. Si el shrink no se pinea, el bug puede regresar invisible (un seed futuro puede no replicarlo). El test pinned garantiza que el fix es estable.

**Caso vacío en P2.3**: el grade-up no encontró bugs nuevos — el código pre-existente (schemas.ts 111 LoC, normalize-address.ts 13 LoC) ya cumplía las 7 propiedades antes del property test. Esto es esperado en un grade-up de un módulo que ya pasó por iteraciones manuales — los property tests actúan como pin futuro contra mutaciones (mutation testing diferido a P3+).

## 13. Decision log — por qué este diseño y no otro

Las decisiones arquitecturales del dominio no son obvias. Documentadas aquí para que un reviewer futuro entienda los trade-offs antes de proponer cambios.

| Decisión | Alternativas descartadas | Por qué |
|---|---|---|
| **Schemas Zod en `apps/worker/src/ws/`, NO en `packages/shared/`** | Mover a shared para "single source of truth" | Frontend no valida server messages (server-authoritative). Locality > prematura abstracción. Si futuro consumidor frontend valida, mover entonces |
| **`z.discriminatedUnion` sobre `z.union`** | Plain `z.union` con todas las variantes | discriminatedUnion es O(1) lookup por discriminator + mejor error messages. union es O(n) y produce errores menos legibles |
| **`safeParse` siempre en boundary** | `parse` con try/catch wrapping | safeParse encapsula el try/catch internamente; menos boilerplate; nunca crashea handler. Anti-pattern data-validation-patterns §6 |
| **`z.object` con strip default (no `looseObject`)** | `looseObject` para forward compat | Boundary INBOUND es untrusted — strip protege contra payload smuggling. Outbound puede ser loose si hay forward compat necesidad (no aplica MVP) |
| **`versionField` opcional con default 1** | Required `v: number` | Backward compat con clientes que aún no envían `v`. Default 1 produce schema válido. Cuando se haga breaking, el discriminator será `v` |
| **`normalizeAddress` con `toLowerCase()`, NO `getAddress()` (checksum)** | viem `getAddress` para checksum form | Checksum es display-only — para keys de queue/sessions/mutex, lowercase es canónico. checksum cambia cuando cambia la spec EIP-55, lowercase es estable |
| **`normalizeAddress` retorna `0x${string}` (template literal)** | Retornar `string` plano | TypeScript enforza el prefijo `0x` en compile-time; previene que un caller pase un slug o ENS por accidente |
| **Property tests viven junto al SUT** | Centralizar en `tests/properties/` | Locality: cuando alguien edita el SUT, los tests adyacentes son lo primero que ven. Convención del proyecto en P1.2-P2.2 |
| **`fast-check` añadido a `packages/shared` devDep** | Mover el property test de normalize-address a worker | El SUT vive en shared; los tests deben vivir junto. Coste devDep (~80KB) es aceptable; no se incluye en bundle |
| **5 INV-X schemas + 2 INV-X normalize = 7 total** | Más INV-X granulares (8-10) | 7 cubre el espacio sin redundancia; cada INV-X tiene un test property con propósito distinto. Más es overengineering |
| **`it()` blocks dentro de cada describe INV-X cuando aplica** | Un solo property gigante por INV-X | INV-BoundaryConstraints tiene 8 boundaries distintos (tier, gameType, length×3, timestamp, choice, versionField) — distribuir en 8 it() blocks mejora legibilidad y aísla failures |

**Cuándo revisitar**: si el frontend empieza a validar server messages, mover schemas server→client a `packages/shared`. Si el envelope crece (`ts`/`cid`/`tc`), revisitar `versionField` y considerar `EnvelopeSchema` separado. Si normalize-address aparece en hot path de matchmaking (>10K ops/s), revisitar si hace falta caching (no aplica MVP).

## 14. Glosario

Términos usados en este doc, en orden de aparición conceptual:

| Término | Significado |
|---|---|
| **Frontera de validación** | Capa única donde input no confiable se convierte en input tipado y validado. Aquí: `safeParse` + `normalizeAddress` |
| **Discriminated union (Zod)** | Union de schemas donde un campo `type` literal único distingue cada variante. Permite O(1) lookup |
| **Discriminator** | El campo (`type` aquí) cuyo valor literal selecciona la variante correcta dentro de la discriminated union |
| **safeParse** | Método Zod que retorna `{success:true, data}` o `{success:false, error}` sin lanzar. Contraste con `.parse()` que lanza ZodError |
| **Strip behavior** | Default de `z.object` en Zod 4: claves no listadas se eliminan del output. Defensa contra payload smuggling |
| **Payload smuggling** | Vector donde el cliente añade claves no listadas que fluyen al estado del worker (prototype pollution, leaks, business logic bypass) |
| **Server-authoritative** | Modelo donde el servidor es la única fuente de verdad. Frontend muestra estado pero no lo valida — confía al server |
| **Tolerant reader / strict writer** | Patrón Postel: aceptar lo más posible al leer (looseObject), emitir lo más estricto al escribir (strict). En CryptoDuels invertido: strict reader (boundary security), tolerant writer (forward compat) |
| **EIP-55 checksum** | Spec de Ethereum para representar address con casing mixto que codifica un checksum. Display-only — para comparaciones se usa lowercase |
| **Idempotente** | `f(f(x)) === f(x)` para todo x. Aplicar la función dos veces no cambia el resultado |
| **Punto fijo** | Valor `y` tal que `f(y) === y`. Para `normalizeAddress`, todo string lowercase válido es punto fijo |
| **Canonical form** | Representación única elegida arbitrariamente para distintas formas equivalentes. Aquí: lowercase es la canonical de un address hex |
| **Boundary constraint** | Restricción numérica con límites explícitos (`min(1).max(6)`). Inclusive/exclusive según `min`/`max` (ambos inclusive en Zod) |
| **Property test** | Test que verifica una propiedad sobre N inputs aleatorios (ej. `INV-IdempotenceLowercase` para todo casing). Complementa example-based |
| **Shrinking (fast-check)** | Cuando un property test falla, fast-check reduce el counterexample al mínimo input que reproduce el fallo. Crítico para REGRESSION pins legibles |
| **REGRESSION pin** | Test determinista que freezea un counterexample histórico. P2.3 no introduce pins porque no se encontraron counterexamples |
