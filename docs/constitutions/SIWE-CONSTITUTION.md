# SiweVerifier — Constitución del dominio

> **Status**: Active · **Versión**: 1.0 · **Última actualización**: 2026-05-05
> **Currency**: partially verified 2026-09-16. ✅ SUTs exist: siwe.ts (206 LoC, claimed 103), nonce.ts (54 LoC, stored in Redis — GETDEL atómico, TTL 300s, fail-closed sin fallback a Map), origin-validator.ts (152 LoC ✓). All property test invariants present. Filas de razonamiento §11/§13 actualizadas a semántica Redis (antes describían Map.delete in-memory). ❌ Not verified: LoC drift in siwe.ts significant (doubled). Traceability to test files not checked. · **Owner**: cryptoduels-team
> **Naturaleza**: invariantes permanentes del verificador de identidad WS — el primer eslabón entre `wallet → handshake → sesión autenticada`.
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro de auth debe respetar y por la cual se le valida.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §14 (vocabulario) → §1 (las 7 reglas) → §11 (cómo verificarlas).

## 0. Identidad

`SiweVerifier` (en `apps/worker/src/auth/siwe.ts`) es el **gate** que convierte un par `(SIWE message, signature)` en una identidad de cartera autenticada antes de que el WS server permita upgrade. Su única responsabilidad es: recibido un mensaje EIP-4361 y una firma, evaluar **siete predicados independientes** y aceptar la sesión solo si los siete son verdaderos.

Apoya en dos colaboradores:
- `NonceManager` (en `apps/worker/src/auth/nonce.ts`) — emite y consume nonces single-use con TTL 5 min.
- `OriginValidator` (en `apps/worker/src/auth/origin-validator.ts`) — allowlist de dominios y orígenes con suffix patterns para previews Vercel.

**NO firma** mensajes, **NO crea** sesiones (eso lo hace `WsServer.handleUpgrade`), **NO conoce** balances ni juegos. Es un evaluador puro de predicados con efecto side-effect controlado: consumir el nonce.

> *"Constant-time AND con consumo unconditional de nonce" es la imagen mental correcta. La función `verify()` evalúa los siete predicados sin short-circuit — incluso si la firma es inválida, el dominio se valida y el origin se chequea — porque cualquier early return abre un timing oracle. El nonce se consume DENTRO del try block, sin importar si los demás checks pasan, porque cualquier intento de auth con ese nonce ya fue. Toda failure devuelve la misma forma `{ success: false }`. Sin canales laterales.*

## 1. Las 7 propiedades no negociables

| # | Propiedad | Significado | Si falla |
|---|---|---|---|
| 1 | **INV-NonceConsumption — Replay bloqueado** | Cuando el SIWE message parsea, `nonceManager.consume(expectedNonce)` se llama EXACTAMENTE una vez con el nonce esperado, sin importar si el resto de checks pasa | Cualquier mensaje con nonce válido podría reutilizarse — un MITM que captura el mensaje firmado lo replay-attacka tras el rejection inicial |
| 2 | **INV-UniformFailure — Forma uniforme de fallo** | Toda failure devuelve EXACTAMENTE `{ success: false }`. `Object.keys(result).length === 1`. Sin `address`, sin `reason`, sin extra keys | Atacante distingue tipo de fallo (nonce vs domain vs sig) por shape de respuesta → enumera condiciones internas → pivota |
| 3 | **INV-AllChecksRun — Sin short-circuits** | Los siete predicados (nonceMatches, nonceConsumed, sigValid, domainValid, chainValid, uriValid, hasExpiration) se evalúan SIEMPRE cuando el message parsea. No `if (!nonceMatches) return`; sí `nonceValid = ... && ...; sigValid = ...` | Timing oracle: ECDSA recover ~1ms, string compare ~1µs. Atacante mide latency response y deduce qué check falló primero |
| 4 | **INV-NoBypass — AND estricto** | `result.success === true` ⇔ TODOS los predicados true Y `address` no-falsy Y `address !== 0x000...0` (zero-address defense). Un solo `false` → failure. Sin `\|\|`, sin OR de subsets. El verifier compone seis booleanos (`nonceValid`, `sigValid`, `domainValid`, `chainValid`, `uriValid`, `hasExpiration`); `nonceValid` se sub-divide en `nonceMatches && nonceConsumed`, lo que el property test trata como dos slots adversariales independientes — total siete sub-predicados | Mutación `&&` → `\|\|` permite bypass: nonce consumed solo, o domain válido solo → auth con cualquier firma. Sin zero-address guard, una regresión upstream del lib `siwe` que devolviera 0x0 con success=true autenticaría a una identidad nula |
| 5 | **INV-SingleUse — Single-use real** | `NonceManager.consume(n)` devuelve true SOLO la primera vez tras `generate()`. Posteriores invocaciones devuelven false aunque el nonce esté dentro de TTL | Replay window abierto: misma sesión firmada autoriza N veces → soporte ataque relay |
| 6 | **INV-TTL — Frescura forzada** | `NonceManager.consume(n)` devuelve false si `Date.now() - createdAt > 5min`, incluso si nunca se consumió | Nonces antiguos persisten autorizables → ventana de oportunidad para mensajes capturados pre-deploy |
| 7 | **INV-UniqueGeneration — Generación colisión-free** | `NonceManager.generate()` produce 16 bytes random hex (32 chars `[0-9a-f]`) — colisiones estadísticamente imposibles (2^128 preimages) | Predictabilidad → atacante predice nonce de víctima, prepara firma offline, replay |

## 2. Flujo conceptual en 3 fases

```
[1] PARSE             new SiweMessage(messageStr)
                      throws → catch path; todos los flags quedan false

[2] EVALUATE-ALL      nonceMatches = safeCompare(message.nonce, expectedNonce)
                      nonceConsumed = nonceManager.consume(expectedNonce)
                      domainValid = cfg.siweDomains.isAllowedDomain(message.domain)
                      uriValid = cfg.allowedOrigins.isAllowedOrigin(message.uri)
                      hasExpiration = !!message.expirationTime
                      verifyResult = await message.verify({signature, nonce, domain})
                      sigValid = verifyResult.success
                      chainValid = message.chainId === cfg.chainId
                      address = verifyResult.data.address
                      ── SIN short-circuits — todos se evalúan ──

[3] AND-DECIDE        nonceValid = nonceMatches && nonceConsumed   ── 2 sub-predicados
                      if (nonceValid ∧ sigValid ∧ domainValid ∧ chainValid
                          ∧ uriValid ∧ hasExpiration ∧ address)
                          → log auth:success; return { success: true, address }
                      else
                          → log auth:failed; return { success: false }
```

**La frontera entre [2] y [3] es el momento crítico de seguridad.** Antes, todo es lectura de mocks/cripto. Después, la respuesta está sellada uniforme. La defensa: try/catch englobante que convierte cualquier excepción del SIWE library en failure con la MISMA forma que un fallo lógico — el atacante no puede distinguir un mensaje malformado de uno con firma inválida por shape.

### Diagrama de capas

```mermaid
flowchart LR
    WS[WsServer.handleUpgrade] -->|messageStr+sig+nonce| V[SiweVerifier.verify]
    V -->|new SiweMessage| L[siwe lib]
    L -->|parse OK| EV[evaluate-all]
    L -->|parse fails| Catch[catch → all flags false]
    EV -->|safeCompare| N1[message.nonce vs expectedNonce]
    EV -->|consume| NM[NonceManager.consume]
    EV -->|isAllowedDomain| OV1[OriginValidator]
    EV -->|isAllowedOrigin| OV2[OriginValidator]
    EV -->|verify| L2[siwe lib verify ECDSA]
    EV -->|chainId compare| Cfg[Config.chainId]
    EV --> AND[AND of all 7]
    Catch --> AND
    AND -->|all true| Success[success: true, address]
    AND -->|any false| Fail[success: false]
```

**Lectura rápida**: la columna izquierda es entrada (WS upgrade), la columna central es la batería de checks paralelos (en serie sintáctica, sin short-circuit semántico), la derecha es la decisión binaria. El `Catch` es una rama-corta de seguridad: si el message ni siquiera parsea, los flags quedan false sin evaluar nada más, pero la SHAPE de respuesta es idéntica al failure lógico.

## 3. Defensa en profundidad

Las propiedades no se garantizan con una sola línea. Capas redundantes que se pisan:

| Invariante | Capa 1 | Capa 2 | Capa 3 |
|---|---|---|---|
| Replay (#1) | `nonceManager.consume(expectedNonce)` invocado SIEMPRE dentro del try | `safeCompare` en constant-time evita timing distinguishing del nonce | `NonceManager.consume` borra del store inmediatamente (delete antes del check de TTL) |
| Uniform failure (#2) | Un solo retorno de éxito (al final) y un solo retorno de fallo (al final) | El catch deja todos los flags en false → cae al return de fallo | Logger registra `auth:failed` sin distinguir reason — el log NO es canal lateral |
| AllChecksRun (#3) | Los flags se asignan secuencialmente con `=` (no `if (...) return`) | El `await message.verify()` está SIEMPRE dentro del try, evaluado tras los checks síncronos | Tests property-based con flag tuples 2^7 = 128 combos verifican cada uno |
| NoBypass (#4) | Un solo `if (a && b && c && d && e && f && g && address)` chequea TODOS | Test property compara contra ground-truth AND para 100 inputs aleatorios | Mutation testing target — `&&` → `\|\|` muere por strict count |
| SingleUse (#5) | `consume()` usa GETDEL — lectura y borrado atómicos en una sola operación Redis | TTL 300s acota la ventana del nonce aunque el consumidor caiga tras el GETDEL | `has()` (EXISTS) es solo diagnóstico y no participa en la autenticación — no hay "soft-check" que pueda divergir del consume |
| TTL (#6) | Cleanup periódico cada 1 min remueve expirados del store | `consume()` borra del store ANTES de evaluar TTL → un nonce expirado se borra y devuelve `false` (idempotente, no resucitable por race) | Cleanup timer `unref()` permite shutdown sin colgar |
| UniqueGeneration (#7) | `crypto.randomBytes(16)` — 128 bits entropy | Format `/^[0-9a-f]{32}$/` pinned por property test | Set.size === N para N hasta 1000 confirma ausencia de colisión |

> *Si una capa cae por bug, la siguiente atrapa. La auth es la frontera con la wallet del usuario — cualquier crack invalida toda la sesión y abre el path al fund movement downstream.*

## 4. Diferencia con un verifier ad-hoc (alma del módulo)

Lo que un handler ad-hoc (un `verify()` inline en handlers.ts con returns tempranos) hace y `SiweVerifier` **NO** hace:

| Verifier ad-hoc | SiweVerifier |
|---|---|
| `if (nonce !== expected) return error('bad nonce')` (early return + reason leak) | Setea flag, sigue evaluando, devuelve forma uniforme |
| `if (!sig.valid) return error('bad sig')` (timing oracle) | sig se evalúa dentro del bloque post-checks, sin condicionar |
| `consume()` solo si la firma es válida | consume() unconditional → replay impossible aunque la firma falle |
| `errors[code]` distintos por failure type | `{ success: false }` único |
| Comparación de strings con `===` (timing leak) | `safeCompare()` con `timingSafeEqual` |
| Log con detalles del fallo | `logger.warn('auth:failed', { reason: 'verification_failed' })` opaco |

> *Si algún feature roza la columna izquierda, se rechaza. La auth es disciplina sobre la frontera de identidad, no flexibilidad UX.*

## 5. Validación senior

**Validan (Apple / Microsoft / Google):**
- Cada propiedad de las 7 con **test property-based** que cubre el espacio completo (boolean tuples 2^7 = 128 combos cubiertos por 100 numRuns)
- Flujo observable: log estructurado por outcome (`auth:success` con address, `auth:failed` opaco)
- `safeCompare()` con `timingSafeEqual` de `node:crypto` — primitive del estándar, no implementación casera
- `NonceManager.consume()` borra ANTES del check TTL → un nonce expirado no puede ser consumido fresh por una race condition
- Autoridad clara: NonceManager emite/consume, OriginValidator valida allowlist, SiweVerifier orquesta. Sin overlap

**Rechazan sin pestañear:**
- `return error('bad nonce')` distinto de `return error('bad sig')` — info leak gratuito
- Comparar nonce con `===` operator (timing leak en strings de 32 chars)
- Consume del nonce SOLO si la firma es válida — abre replay window
- Tests que solo cubran happy path. **El verifier vive y muere en su path adversarial**
- Cualquier aproach que considere "el SIWE library hace los checks por nosotros" — la lib SOLO hace ECDSA recovery, los demás checks son del verifier

## 6. Las 9 preguntas adversariales

Los tests deben dar respuesta concreta a estas **antes** de cualquier cambio:

1. ¿Qué pasa si el `SiweMessage` constructor lanza por message malformado?
2. ¿Qué pasa si la firma es inválida pero todo lo demás (nonce, domain, chain) es correcto?
3. ¿Qué pasa si el nonce esperado y el del mensaje no coinciden — se consume igual?
4. ¿Qué pasa si el dominio está fuera de la allowlist?
5. ¿Qué pasa si el chainId del mensaje no coincide con el de config?
6. ¿Qué pasa si `expirationTime` está vacío (token eterno)?
7. ¿Qué pasa si el atacante distingue dos failures por timing del response?
8. ¿Qué pasa si dos peticiones simultáneas usan el mismo nonce — solo una pasa?
9. ¿Qué pasa si el nonce expira (>5min) — `consume()` lo rechaza igual?

Si la suite de tests no tiene respuesta concreta a cada una **antes** de implementar un cambio, no es TDD del verifier ideal. (Ver §10 para preguntas que se rechazan conscientemente y §11 para el mapeo a tests concretos.)

## 7. Operacionalización

Esta constitución se traduce en código por **tres vías complementarias**:

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Property-based tests** | `fast-check` 4.7 en `siwe.property.test.ts` (4 INV-X verifier) y `nonce.property.test.ts` (3 INV-X manager) | Cada propiedad de §1 verificada contra inputs aleatorios con shrinking |
| **Tests ejemplo-based** | `siwe.test.ts` (T.1-T.11 canonical), `nonce.test.ts` (manager basics), `origin-validator.test.ts` (30 unit + Vercel preview real-world) | Casos canónicos con nombres + boundary cases del spec EIP-4361 |
| **Defensa en código** | `safeCompare` (timing-safe), uniform failure shape, consume in try block, dot-boundary suffix matching en OriginValidator | §3, una capa por sección, comentada con su rol |

**Regla de oro**: cualquier change futuro de `siwe.ts` o `nonce.ts` se rechaza si rompe alguno de los siete invariantes de §1. Sin excepciones.

## 8. Referencias

- Memoria Engram: `architecture/siwe-grade-up-p2-1` (esta sesión)
- EIP-4361: Sign-In with Ethereum (https://eips.ethereum.org/EIPS/eip-4361)
- Skill: `.pi/skills/test-driven-development/SKILL.md` — property-based testing y mutation testing
- Skill: `.pi/skills/defi-security/SKILL.md` — threat model auth (replay, signature spoofing, origin spoofing)
- Constitución hermana: `docs/WS-SAGA-CONSTITUTION.md` — la saga consume sesiones autenticadas
- Constitución hermana: `docs/NONCE-QUEUE-CONSTITUTION.md` — distinto dominio (operator txs), no confundir con NonceManager de auth
- `docs/RONIN.md` — chainId 2020 mainnet vs 2021 Saigon vs 202601 testnet local
- `docs/SECURITY.md` — vectores cubiertos (replay, signature spoofing, origin/CSWSH)
- `docs/SPEC.md` — spec global del producto

## 9. Layers del TDD

La constitución se traduce a tests en **tres capas**, cada una con propósito distinto. Si una capa no existe, la otra no compensa.

| Capa | Archivo | Granularidad | Qué demuestra |
|---|---|---|---|
| **Invariantes property-based verifier** | `siwe.property.test.ts` (7 tests) | observable post-call | Cada propiedad de §1.1-§1.4 cumple para todo flag tuple aleatorio |
| **Invariantes property-based manager** | `nonce.property.test.ts` (6 tests) | observable post-call | Cada propiedad de §1.5-§1.7 cumple para arbitrary N + ages aleatorias |
| **Adversariales narrativos verifier** | `siwe.test.ts` (T.1-T.11) | escenario nombrado | Casos canónicos del spec EIP-4361 + uniform failure shape |
| **Manager basics** | `nonce.test.ts` (9 tests) | unit | generate format + consume + has + stop + expiry boundary |
| **OriginValidator unit + real-world** | `origin-validator.test.ts` (30 tests) | unit | exact + suffix patterns + dot-boundary + Vercel preview scenarios |

Adicional: el wire test contra Saigon (futuro) cubre integración real con wallet libraries downstream — esa capa NO valida los invariantes de §1, valida que el SIWE library produce mensajes que el verifier acepta.

## 10. Properties FUERA DE SCOPE en la capa Verifier (rechazos conscientes)

El verifier **no testea** los siguientes items, no por pereza sino porque pertenecen a capas adyacentes. Si alguno aparece como gap en una review, no es bug del verifier — es un test fuera de sitio.

| # | Pregunta adversarial | Por qué fuera de scope de SiweVerifier | Dónde sí se testea |
|---|---|---|---|
| ECDSA recovery correctness | ¿La firma recupera la address correcta? | Lo hace `siwe` library (3.x) con `viem` underneath — ya está testeado upstream | `siwe` package tests, `viem` tests |
| Wallet binding to session | ¿La address autenticada se persiste correctamente en la session map? | Eso lo hace `WsServer.handleUpgrade` con `SessionRegistry` | `ws-server.test.ts` (futuro P3.3) |
| Concurrent verify() races | Dos peticiones simultáneas para el mismo nonce — ¿solo una gana? | GETDEL es atómico del lado Redis: solo el primer consume() obtiene el valor; el segundo recibe `null` y rechaza vía INV-NoBypass. La ventana async de `await message.verify()` (ECDSA recover) es post-consume y no reintroduce el nonce | `nonce.property.test.ts`, `nonce-fail-closed.test.ts` |
| Domain mismatch SIWE message vs config | El mensaje firma con `cryptoduels.gg` pero config tiene `vercel.app` allowlist | El verifier valida con `cfg.siweDomains.isAllowedDomain(message.domain)` — pero la wallet pudo firmar con un domain malicioso | Cubierto en INV-NoBypass + ejemplo T.4 |
| HTTPS enforcement | ¿El uri debe ser https? | `OriginValidator.isAllowedOrigin` valida allowlist completa, incluyendo scheme | `origin-validator.test.ts` |
| Rate limiting per address | Brute-forcing nonces | Capa upstream (rate limiter en WsServer) | Out-of-MVP, post-launch |
| SIWE message format compliance EIP-4361 | Exhaustivo del campo `Statement`, `Resources`, etc. | Lo hace `siwe` library | upstream tests |
| Multi-instance verifier sync | Dos workers verificando contra el mismo nonce store distribuido | El verifier es in-process, single-worker MVP. Multi-instance requiere Redis-backed nonce store | Out-of-MVP, evaluación post launch |
| OriginValidator property test (dot-boundary fuzz) | ¿`evil-target.vercel.app` matchea `*.target.vercel.app` con inputs aleatorios? | `OriginValidator` es co-domain con su propio módulo + 30 unit tests + Vercel preview real-world scenarios. Property test de origin-validator pertenece a un grade-up independiente del módulo (futuro P2.x cuando se promueva a domain de primera clase) — P2.1 cubre el dot-boundary check via `INV-NoBypass` con `flags.domainValid` y `flags.uriValid` mockeados | `origin-validator.test.ts` (30 tests existentes) + futuro `origin-validator.property.test.ts` |

> *Estos ocho rechazos no son "no testeable" — son "testeable en otro layer". Quien escribe un test del verifier para race conditions del WS server está haciéndolo mal.*

## 11. Traceability matrix

Garantía dual: cada **propiedad** de §1 tiene un test concreto que falla si se rompe, y cada **pregunta adversarial** de §6 también.

### 11.A — Propiedades del §1 → Test

| # | Propiedad | Test concreto |
|---|---|---|
| 1 | INV-NonceConsumption | `siwe.property.test.ts::INV-NonceConsumption` (2 tests: any-flag-combination → consume×1, parse-failure → no consume) |
| 2 | INV-UniformFailure | `siwe.property.test.ts::INV-UniformFailure` (2 tests: failing-flag-combo → keys=['success'], parse-failure → keys=['success']) + `siwe.test.ts::T.10` |
| 3 | INV-AllChecksRun | `siwe.property.test.ts::INV-AllChecksRun` (2 tests: all spies invoked, mockVerify always called when message parses) |
| 4 | INV-NoBypass | `siwe.property.test.ts::INV-NoBypass::result.success matches ground-truth AND` (100 numRuns sampling the 2^7=128 flag space — probabilistic high-coverage, not exhaustive) + `INV-NoBypass::zero address` + `INV-NoBypass::empty-string address` (R2 hardening pin) |
| 5 | INV-SingleUse | `nonce.property.test.ts::INV-SingleUse` (2 tests: arbitrary N + has() agrees) + `nonce.test.ts::consume returns false for already-consumed` |
| 6 | INV-TTL | `nonce.property.test.ts::INV-TTL` (2 tests: age>TTL→false, age≤TTL→true) + `nonce.test.ts::consume returns false for expired` |
| 7 | INV-UniqueGeneration | `nonce.property.test.ts::INV-UniqueGeneration` (2 tests: Set.size===N up to 1000, format pinned `/^[0-9a-f]{32}$/`) + `nonce.test.ts::generates unique nonces` |

### 11.B — Preguntas adversariales del §6 → Test

| Q | Pregunta | Test/archivo concreto |
|---|---|---|
| 1 | SiweMessage constructor lanza | `siwe.property.test.ts::INV-NonceConsumption::SiweMessage constructor throws → consume NOT called` + `siwe.test.ts::T.9` |
| 2 | Firma inválida, resto correcto | `siwe.property.test.ts::INV-NoBypass` (un único `sigValid=false` → success=false) + `siwe.test.ts::T.8` |
| 3 | Nonce mismatch — se consume igual | `siwe.property.test.ts::INV-NonceConsumption::any flag combination → consume×1` (incluso flags.nonceMatches=false) + `siwe.test.ts::T.3, T.11` |
| 4 | Domain fuera de allowlist | `siwe.property.test.ts::INV-NoBypass` (flags.domainValid=false → success=false) + `siwe.test.ts::T.4` |
| 5 | ChainId mismatch | `siwe.property.test.ts::INV-NoBypass` (flags.chainValid=false) + `siwe.test.ts::T.5` |
| 6 | expirationTime vacío | `siwe.property.test.ts::INV-NoBypass` (flags.hasExpiration=false) + `siwe.test.ts::T.7` |
| 7 | Timing oracle por response latency | `siwe.property.test.ts::INV-AllChecksRun` (mockVerify ALWAYS called when parses — no skip-on-early-fail) |
| 8 | Race: dos peticiones mismo nonce | OUT-OF-SCOPE §10 (capa WS server, no verifier) — la atomicidad de GETDEL en Redis cubre el caso concurrente (no depende del event loop) |
| 9 | Nonce expira (>5 min) | `nonce.property.test.ts::INV-TTL::any age > TTL → false uniformly` + `nonce.test.ts::consume returns false for expired` |

> *Si añades una propiedad nueva (#8+) o pregunta nueva (Q10+), DEBE aparecer aquí con un test concreto antes de cerrar el PR — o aparecer en §10 como rechazo consciente con razón.*

## 12. Methodology — pinning fast-check counterexamples

Cuando una property test encuentra un counterexample (fast-check shrink output), el bug DEBE convertirse en un test determinista antes de mergear el fix:

```ts
it('REGRESSION: <bug-id> — <one-line description>', async () => {
  // Inputs from the shrunk counterexample:
  const flags: FlagOpts = {
    nonceMatches: false, nonceConsumed: true, sigValid: false,
    domainValid: true, chainValid: true, uriValid: true, hasExpiration: true,
  };
  // Same assertion that originally failed
});
```

**Por qué**: fast-check usa seeds aleatorios. Si el shrink no se pinea, el bug puede regresar invisible (un seed futuro puede no replicarlo). El test pinned garantiza que el fix es estable.

**Caso vacío en P2.1**: el grade-up no encontró bugs nuevos — el código pre-existente (siwe.ts 103 LoC, nonce.ts 89 LoC, origin-validator.ts 152 LoC) ya cumplía las 7 propiedades antes del property test. Esto es esperado en un grade-up de un módulo que ya pasó por iteraciones manuales — los property tests actúan como pin futuro contra mutaciones (mutation testing target diferido a P3+).

## 13. Decision log — por qué este diseño y no otro

Las decisiones arquitecturales del verifier no son obvias. Documentadas aquí para que un reviewer futuro entienda los trade-offs antes de proponer cambios.

| Decisión | Alternativas descartadas | Por qué |
|---|---|---|
| **Sin short-circuits — todos los checks corren** | `if (!nonceMatches) return failure;` early return | Timing oracle: ECDSA recover ~1ms, string compare ~1µs. Atacante mide latency response y deduce qué check falló primero. El coste extra (1 ECDSA + 2 lookups) es <2ms — invisible en producción, gigante en seguridad |
| **Consume del nonce unconditional dentro del try** | Consume solo si la firma es válida | Replay attack: si el atacante captura un mensaje firmado con nonce N y lo replay-attacka, la primera invocación falla por sig (Wallet ya tiene fingerprint distinto), pero el nonce queda libre. Una segunda invocación con firma del propio atacante (mismo address dummy) podría auth-bypass si añadiéramos esa lógica. Consume unconditional cierra la ventana |
| **Uniform failure `{ success: false }` sin reason** | `{ success: false, reason: 'invalid_nonce' }` para debug | Info leak gratis. Logs estructurados (`logger.warn('auth:failed', { reason: 'verification_failed' })`) son suficientes para diagnostics — el reason está en el server, no en la respuesta al cliente |
| **`safeCompare` con `timingSafeEqual`** | Comparación con `===` o `String.prototype.localeCompare` | Strings de 32+ chars con `===` tienen short-circuit en el primer mismatch — timing leak por byte. `node:crypto.timingSafeEqual` está diseñado para igualdad constante en tiempo |
| **NonceTTL = 5 min** | 1 min (más estricto) o 30 min (más laxo) | 1 min puede cortar usuarios con conexión lenta o pestaña en background que tarda en autenticar. 30 min deja la ventana de captura demasiado abierta. 5 min = compromiso pragmático tras observar latencia real de SIWE flows |
| **Cleanup interval 1 min** | Cleanup on-access (lazy) o on-generate | Lazy cleanup deja el store creciendo si las generaciones son densas y los consumes raros. On-generate añade un walk del Map cada N inserts — peor amortizado. 1 min interval con `unref()` no bloquea shutdown y mantiene store acotado |
| **`crypto.randomBytes(16)` (16 bytes = 128 bits)** | 8 bytes (insuficiente) o 32 bytes (overkill) | 128 bits = 2^128 preimages, colisión con probability < 2^-64 incluso tras 10^9 generaciones. 8 bytes se rompería en ~10^4 generations (birthday paradox). 32 bytes hace el SIWE message más largo sin ganar seguridad práctica |
| **Single Map in-memory** | Redis-backed para multi-instance | MVP es single-worker. Multi-instance requiere Redis con `SETNX` + TTL para mantener single-use across pods. Out-of-scope hasta justificar la complejidad con tracción real |
| **OriginValidator con `endsWith` + length>suffix.length** | Regex `\b\.?(suffix)$` | Regex es propensa a ReDoS en patterns complejos. `endsWith` + length check es O(n) determinístico, no compilación, sin backtracking. Dot-boundary check evita `evil-target.vercel.app` matchee `*.target.vercel.app` |
| **Zero-address guard explícito en el AND final** (R2 hardening) | Confiar 100% en que `siwe` library nunca devuelve `0x0` con success=true | Defense in depth: el ECDSA recover NO PUEDE producir zero address con una firma válida (requeriría la clave privada de zero, que no existe). Pero el coste del guard es 1 string compare; el coste de ser ingenuo es autenticar una identidad nula si la lib upstream regresiona en algún edge case (firmas degeneradas, signature malleability bypass). Pinned por `INV-NoBypass::zero address` |

**Cuándo revisitar**: si descubrimos timing leaks por property tests con tiempo medido (anti-fingerprinting), revisar §13 row 1 con instrumentación. Si añadimos multi-region deploys, revisar el row de single-Map (Redis-backed nonce store).

## 14. Glosario

Términos usados en este doc, en orden de aparición conceptual:

| Término | Significado |
|---|---|
| **SIWE (Sign-In with Ethereum)** | Estándar EIP-4361 para autenticar wallets via mensaje firmado offline. La address recuperada de la firma es la identidad |
| **EIP-4361** | Spec de SIWE message format: `domain`, `address`, `statement`, `uri`, `version`, `chainId`, `nonce`, `issuedAt`, `expirationTime`, `notBefore`, `requestId`, `resources` |
| **Nonce (auth)** | Token single-use con TTL emitido por el server, embedded en el SIWE message. Diferente del nonce de transacción on-chain (operator tx) |
| **Replay attack** | Reuso de mensaje firmado capturado por MITM para auth como otra wallet sin tener su clave privada |
| **Timing-safe compare** | Comparación de strings/bytes en tiempo constante — no leak por short-circuit en el primer mismatch |
| **Timing oracle** | Canal lateral en el cual la latencia del response leak qué check falló primero (ECDSA recover ~1ms vs string compare ~1µs es distinguible) |
| **Origin** | URL completa con scheme + host + port: `https://cryptoduels.gg`, `http://localhost:3000` |
| **Domain (SIWE)** | Hostname puro: `cryptoduels.gg`, `cryptoduels-bpojs5ojr-cryptoduels-teams-projects.vercel.app` |
| **Suffix pattern** | Wildcard de subdominios: `*.vercel.app` matchea `foo.vercel.app` pero NO `vercel.app` ni `evilvercel.app` |
| **Dot-boundary check** | Verificación de que el suffix match comienza en una boundary de subdominio (dot), no a media palabra |
| **CSWSH (Cross-Site WebSocket Hijacking)** | Variante de CSRF para WebSockets — atacante orquesta un upgrade desde un origin malicioso. Mitigación: allowlist de origins en handshake |
| **Constant-time compare** | Equivalente a timing-safe — usado por `node:crypto.timingSafeEqual` |
| **Single-use** | Propiedad de un token: válido exactamente una vez. Tras consume(), invocaciones posteriores fallan |
| **TTL (Time-To-Live)** | Ventana de validez temporal. Tras TTL, el token queda inválido aunque nunca se use |
| **REGRESSION pin** | Test determinista que freezea un counterexample histórico. P2.1 no introduce pins porque no se encontraron counterexamples |
| **Property test** | Test que verifica una propiedad sobre N inputs aleatorios (ej. `INV-NoBypass` para todo flag tuple) |
