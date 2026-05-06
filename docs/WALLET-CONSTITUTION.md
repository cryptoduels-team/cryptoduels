# WALLET Constitution

> Spec ejecutable de los 3 SUTs del dominio `web/wallet` —
> `WalletQueryPredicates`, `WalletErrorParsers`, `AmountInputValidator`.
> Patrón P4.2 (REWRITE-espejo de CHESS-CONSTITUTION): 7 INV-X distribuidos sobre 3 SUTs.
> Fila P4 del TDD-ROADMAP — primer dominio frontend bajo property-grade.

## §1 Invariantes formales — 7 INV-X distribuidos

| ID | SUT | Invariante | Por qué importa |
|----|-----|------------|-----------------|
| INV-PredicateRejectsGarbage | WalletQueryPredicates | Para CUALQUIER queryKey malformado (no-array, length < 2, params nulo, params no-objeto, params sin `functionName`/`args`/`address`), los 3 predicates (`isPlayerBalanceQuery`, `isUsdcBalanceQuery`, `isAllowanceQuery`) retornan `false` sin lanzar | Fund-safety por defensa: si un predicate lanzara o retornara `true` ante input garbage, una invalidación masiva podría matchear queries no relacionadas y producir refetches espurios o, peor, sobrescribir cache de otra query con `setQueriesData` |
| INV-PlayerBalancePredicateAndAuthority | WalletQueryPredicates | `isPlayerBalanceQuery(qk, player)` retorna `true` SI Y SOLO SI las 3 condiciones se cumplen simultáneamente: `params.functionName === 'balances'` Y `params.address === VAULT_ADDRESS` Y `params.args[0] === player`. Cualquier mismatch en uno de los 3 ejes ⇒ `false` | Sin esta cota, una invalidación post-deposit podría matchear queries de otro contrato (USDC.balanceOf en lugar de Vault.balances), refetching contra el RPC y reintroduciendo el bug de stale read que motivó este código (Engram #397) |
| INV-AllowancePredicatePlayerIsolation | WalletQueryPredicates | `isAllowanceQuery(qk, owner)` retorna `true` SOLO si `params.args[0] === owner` exacto. Para CUALQUIER otra address `other ≠ owner`, retorna `false`. Ningún predicate matchea queries de otro jugador | Aislamiento: un usuario nunca debe poder afectar (vía optimistic update post-tx) el cache del jugador conectado en otra pestaña del mismo navegador. Esta es la primera línea de aislamiento en multi-account |
| INV-ParserAlwaysSpanishMessage | WalletErrorParsers | Para CUALQUIER input `unknown` (`null`, `undefined`, `string`, `number`, `Error` con mensaje arbitrario, objeto plano), `parseWriteError(x)` y `parseWithdrawError(x)` retornan un string no-vacío (length > 0) que pertenece al catálogo cerrado de mensajes RAE-en-español documentado | UX: el parser es la última frontera entre stack traces de viem/wagmi y la pantalla del usuario. Si retornara un valor falsy o el mensaje raw del Error, expondríamos detalles internos (gas estimation errors, inner revert encoding) que el usuario no puede accionar |
| INV-ParserCriticalCodeMapping | WalletErrorParsers | Para Error cuyo `message` contiene cada uno de los discriminadores (`User rejected`, `user rejected`, `reverted`, `insufficient funds`, `InsufficientBalance`, `PlayerInDuel`), el parser retorna el mensaje exacto del catálogo correspondiente. Match es por `String.prototype.includes` (sub-string) y respeta orden documentado de prioridad (cancelación > revert > funds > InsufficientBalance > PlayerInDuel) | Determinismo y trazabilidad: los soporte/usuarios deben poder copiar el mensaje y mapearlo a la causa raíz sin ambigüedad. Un parser que reordene prioridades produciría falsos positivos (un revert con mensaje "user rejected the request" se mostraría como cancelación cuando en realidad reverted) |
| INV-AmountInputAcceptsValid | AmountInputValidator | Para CUALQUIER string compuesto solo por dígitos, máximo un punto, y como mucho 2 dígitos tras el punto (`""`, `"0"`, `"100"`, `"0.5"`, `"100.55"`, `"."`), `isValidAmountInput(x)` retorna `true` | El input USDC nunca debe bloquear keystrokes válidos del usuario. Si rechaza el empty string, el campo no se puede borrar; si rechaza dígitos válidos, el usuario no puede teclear el monto correcto |
| INV-AmountInputRejectsInvalid | AmountInputValidator | Para strings con letras (`"abc"`), 3+ decimales (`"0.001"`), múltiples puntos (`"1.2.3"`), prefijo signo (`"-1"`, `"+1"`), notación científica (`"1e5"`), espacios internos (`"1 0"`), unicode no-ASCII, retorna `false` | Anti-bypass: el campo es la primera línea contra inputs maliciosos antes de `parseUnits` (que también validaría pero perdería el feedback inmediato visual). Si el validator aceptara `"1e10"`, el usuario tipearía un monto que `parseUnits` luego rechazaría con un error críptico |

## §2 SUT 1 — WalletQueryPredicates

`apps/web/src/wallet/hooks/usePlayerBalance.ts` (3 funciones puras exportadas: `isPlayerBalanceQuery`, `isUsdcBalanceQuery`, `isAllowanceQuery`).

**Origen**: born from bugfix `bugfix/ronin-stale-read-after-write` (Engram #397) — Ronin public RPC tiene ~3s de read-after-write delay; la solución fue parsear el evento `Deposited`/`Withdrawn` del receipt + optimistic cache update vía `setQueriesData` con `predicate` + delayed `invalidateQueries` (4s). Los 3 predicates filtran el queryKey de Wagmi v2 (`['readContract', { address, functionName, args, chainId }]`).

**Responsabilidades**:
- Filtrar wagmi v2 readContract queryKeys para targeting selectivo de mutations cache (vault `balances`, USDC `balanceOf`, USDC `allowance`).
- Soportar 4 ejes de matching: shape (`Array.length >= 2`), `params` object presence, `functionName` match, `args[0]` match (player/owner address).
- `isPlayerBalanceQuery` añade un eje extra: `params.address === VAULT_ADDRESS` (porque `balances` solo existe en el Vault).

**Dependencias**:
- `VAULT_ADDRESS` desde `@/contracts/addresses` (puede ser undefined en dev sin env vars).

**No-responsabilidades**:
- No leer ni mutar cache — solo filtrar. La mutación la hace `queryClient.setQueriesData`/`invalidateQueries`.
- No validar address checksum — Wagmi ya normalizó al producir el queryKey.

## §3 SUT 2 — WalletErrorParsers

`apps/web/src/wallet/lib/parse-errors.ts` (2 funciones puras: `parseWriteError`, `parseWithdrawError`).

**Responsabilidades**:
- Mapear viem/wagmi write errors a mensajes en español del catálogo cerrado.
- Cubrir casos: cancelación por usuario, revert con razón explícita, revert genérico, gas insuficiente, error custom del Vault (`InsufficientBalance`), error custom del Vault matchmaking-game (`PlayerInDuel` — solo `parseWriteError`).
- Fallback determinista en `'Error desconocido. Intenta nuevamente.'` para inputs no-Error o Error con mensaje desconocido.

**Diferencias `parseWriteError` vs `parseWithdrawError`**:
- `parseWriteError` (deposit flow) maneja `PlayerInDuel` — el deposit puede revertir si el jugador entra en un duelo durante el approve.
- `parseWithdrawError` retorna `'Saldo insuficiente en el vault'` (no `'Saldo USDC insuficiente en el vault'`) y `'Transacción revertida por el contrato'` (genérico) en lugar de extraer `reason:`.

**Dependencias**: ninguna runtime — funciones puras sobre `Error.message`.

**No-responsabilidades**:
- No traducir errores del wallet provider (Tanto, MetaMask) que vengan en otros idiomas — el catálogo está calibrado para los mensajes que viem 2.x emite en inglés.
- No telemetría — el call-site (`useDepositFlow`/`useWithdrawFlow`) hace `console.error` con el error original.

## §4 SUT 3 — AmountInputValidator

`apps/web/src/wallet/lib/amount-validator.ts` (extraído en P4.2 desde `apps/web/src/wallet/ui/AmountInput.tsx`). 1 función pura: `isValidAmountInput`.

**Responsabilidades**:
- Validar que un string es tipeable en el campo USDC: dígitos + máximo 1 punto + ≤ 2 decimales.
- Aceptar el empty string (campo borrado) — el regex original `/^\d*\.?\d{0,2}$/` ya lo aceptaba pero lo separamos como rama explícita por legibilidad.

**Dependencias**: ninguna.

**No-responsabilidades**:
- NO valida que el monto sea > 0 (eso es submit-time).
- NO valida que el monto quepa en USDC.balanceOf (eso es submit-time + on-chain).
- NO trim whitespace exterior — la responsabilidad es del browser (`<input type="text">` no añade leading/trailing whitespace en `e.target.value` salvo que el usuario los teclee dentro).

## §5 SUTs no testeados con property — example tests suficientes

| SUT | Razón |
|-----|-------|
| `useDepositFlow` (hook) | Compuesto: state machine + wagmi mutations + queryClient cache + receipt parsing. Property test necesitaría `renderHook` + mock infraestructural masivo (wagmi, react-query, viem). El example test existente (`useDepositFlow.test.ts`) cubre el state machine; las invariantes profundas viven en `parseWriteError` y `WalletQueryPredicates` (ambos cubiertos en P4.2) |
| `useWithdrawFlow` (hook) | Mismo razonamiento que deposit |
| `useUsdcBalance`, `usePlayerBalance` (hooks de read) | Wrappers thin sobre `useReadContract`; example tests cubren la composición y el `formatUnits` |
| `WalletShell`, `BalanceCard`, `DepositPage`, `WithdrawPage` (componentes UI) | Property tests sobre componentes UI completos no aportan invariantes profundas — son testeo de render. E2E (Playwright) cubre los flows visuales |

## §6 Cross-cutting concerns

- **Aislamiento entre SUTs**: los 3 SUTs son funciones puras (sin estado compartido). Ningún property test de un SUT depende de otro.
- **Fund-safety prevenido**: los 3 SUTs son frontera contra fund-loss indirecta — un bug en query predicates produce stale reads (user toma decisión sobre balance equivocado); un bug en error parsers oculta cancelaciones; un bug en amount validator permite tipear montos imposibles. Property tests formalizan estas garantías.
- **No casino terminology**: 0 ocurrencias de bet/wager/gamble en mensajes del parser. Solo "transacción", "duelo", "saldo", "vault".

## §7 Test architecture

- **Framework**: Vitest 4.1 con `pool: 'forks'` + `environment: 'jsdom'` (config `apps/web/vitest.config.ts`).
- **Property library**: `fast-check` 4.7 (`fc.assert(fc.property(...))` — la mayoría sync; uno con `fc.asyncProperty` si aplicara, no es el caso aquí).
- **Mocks**: módulo-level `vi.mock('@/contracts/addresses', ...)` para fijar `VAULT_ADDRESS` determinista (mismo patrón que los example tests existentes en `usePlayerBalance.test.ts`).
- **Anti-patterns aplicados desde commit 1** (cross-grade-up Engram #1019, #1032, #1037):
  - **property-test-no-op-coverage**: cada property assertea return value / side-effect; nunca un input.
  - **branch-coverage-property-test-gap**: invariantes con 2 branches (e.g., aceptar vs rechazar) split en 2 it() distintos.
  - **arbitrary-bootstrap-collision**: `addressFromSeed(n+1)` evita generar `0x0000…0000`.
  - **sanity-check-rules-out-vacuous-pass**: cada property tiene un assertion previo de "el SUT realmente fue ejercitado" (e.g., `expect(VAULT_ADDRESS).toBeDefined()` antes de comparar contra él).
  - **drift-resistant-traceability-anchor**: §10 ancla por nombre del `it()` block, no línea.
- **`numRuns` por property**: 25 (consistente con P4.1 — balance CI-time vs cobertura).

## §8 Fund-safety semantics — deep-dive

Los 3 SUTs forman una **defense-in-depth** contra fund-loss indirecta:

1. **AmountInputValidator** (capa keystroke): si rechaza valores válidos, el usuario no puede pagar. Si acepta inválidos, `parseUnits` revierte con error críptico. Ambos extremos rompen UX, pero el primero es peor (usuario abandona).
2. **WalletErrorParsers** (capa post-tx): mapea la realidad del rejection/revert al usuario. Un mensaje genérico ("Error desconocido") cuando en realidad fue cancelación lleva al usuario a reintentar y consumir gas extra. Un mensaje de cancelación cuando en realidad fue revert oculta un bug serio.
3. **WalletQueryPredicates** (capa post-confirm): aislán el cache update entre players y entre contratos. Sin estos predicates, un evento `Deposited` de player A invalidaría el cache de player B (refetch innecesario contra Ronin RPC, que tiene ~3s de delay y devuelve stale).

## §9 Mock conventions — interfaces explícitas

Para SUTs frontend que dependen de `VAULT_ADDRESS`, mockeamos el módulo de addresses con `vi.mock` declarativo. Razón: misma constancia que P3.X — el mock declara qué subset del módulo el SUT consume.

```typescript
vi.mock('@/contracts/addresses', () => ({
  VAULT_ADDRESS: '0x1234567890123456789012345678901234567890' as `0x${string}`,
  USDC_DECIMALS: 6,
  CHAIN_ID: 2020,
}));
```

**Limitación conocida** (cross-grade-up MEDIUM informational): el mock NO es strict static subset del módulo real (que exporta también `USDC_ADDRESS`, `RESOLVER_ADDRESS`, etc.). El SUT bajo test (`usePlayerBalance.ts`) sólo consume `VAULT_ADDRESS`, `CHAIN_ID`. Mismo gap pendiente que P3.3+P3.4+P4.1 — follow-up worker-and-web-wide programado.

## §10 Property tests breakdown + traceability

| File | INV-X cubiertas | it() blocks | Razón del split |
|------|-----------------|------------:|------------------|
| `wallet-query-predicates.property.test.ts` | INV-PredicateRejectsGarbage, INV-PlayerBalancePredicateAndAuthority, INV-AllowancePredicatePlayerIsolation | 3 | Una invariante por it(); los 3 predicates comparten arbitraries via helper `arbitraryGarbageQueryKey()` |
| `wallet-error-parsers.property.test.ts` | INV-ParserAlwaysSpanishMessage, INV-ParserCriticalCodeMapping | 2 | Dos invariantes ortogonales; ambos parsers cubiertos en cada it() |
| `amount-validator.property.test.ts` | INV-AmountInputAcceptsValid, INV-AmountInputRejectsInvalid | 2 | Dos branches mutuamente excluyentes (acepta vs rechaza); cada una en su propio it() — branch-coverage-property-test-gap aplicado |

Total: 7 INV-X / 7 it() blocks distribuidos sobre 3 SUTs. Anchored por **nombre del `it()` block** (drift-resistant — los nombres son estables y matchean 1:1 con `it(...)` titles via grep).

| Propiedad | Archivo | Anchor (`it()` title — match exacto en grep) |
|-----------|---------|----------------------------------------------|
| INV-PredicateRejectsGarbage | `wallet-query-predicates.property.test.ts` | `INV-PredicateRejectsGarbage — los 3 predicates retornan false sin throw para cualquier queryKey malformado` |
| INV-PlayerBalancePredicateAndAuthority | `wallet-query-predicates.property.test.ts` | `INV-PlayerBalancePredicateAndAuthority — true SI Y SOLO SI functionName=balances Y address=VAULT Y args[0]=player` |
| INV-AllowancePredicatePlayerIsolation | `wallet-query-predicates.property.test.ts` | `INV-AllowancePredicatePlayerIsolation — args[0] ≠ owner ⇒ false (aislamiento entre cuentas)` |
| INV-ParserAlwaysSpanishMessage | `wallet-error-parsers.property.test.ts` | `INV-ParserAlwaysSpanishMessage — ambos parsers retornan string del catálogo para cualquier input arbitrario` |
| INV-ParserCriticalCodeMapping | `wallet-error-parsers.property.test.ts` | `INV-ParserCriticalCodeMapping — Error con discriminador conocido mapea al mensaje exacto del catálogo` |
| INV-AmountInputAcceptsValid | `amount-validator.property.test.ts` | `INV-AmountInputAcceptsValid — strings con dígitos + ≤1 punto + ≤2 decimales pasan` |
| INV-AmountInputRejectsInvalid | `amount-validator.property.test.ts` | `INV-AmountInputRejectsInvalid — letras, 3+ decimales, signos, notación científica fallan` |

## §11 Decision log

1. **Sub-pattern REWRITE-espejo (no ENRICH)** — primer dominio frontend, no había constitución previa para `web/wallet`. Espejo directo de CHESS-CONSTITUTION (P4.1).
2. **3 SUTs en distribución 3-2-2** — los predicates (3 funciones) se agrupan por compartir el queryKey shape; los parsers (2 funciones) se agrupan por catálogo común; el validator (1 función) es atómico. La distribución 3-2-2 emerge naturalmente del scope.
3. **Hooks NO entran en el property layer** — `useDepositFlow`, `useWithdrawFlow`, `useUsdcBalance`, `usePlayerBalance` son composiciones React + wagmi; el ROI de property test sería bajo vs el coste de mockear toda la infra. Las invariantes profundas viven en las funciones puras que los hooks consumen.
4. **`AmountInput.tsx` regex extraída a archivo lib** — la regex era inline en el handler del componente; extraerla a `amount-validator.ts` no cambia comportamiento (verificado por example test post-extracción) y la hace property-testeable.
5. **`numRuns: 25`** — consistente con P3.1-P4.1.
6. **No mutation testing en P4.2** — diferido (mismo razonamiento que P3.X+P4.1: example tests robustos cubren el camino feliz; mutation se evalúa post-merge si aparece regresión).
7. **`fast-check` añadido como devDep explícito** — el monorepo usa `shamefully-hoist=true`, así que `fast-check` ya resolvía transitivamente. Aún así se declara explícito en `apps/web/package.json` (Apple/MS/Google standard: dependencies should be declared, no implicit hoist coupling).
8. **No invariante cross-SUT** — los 3 SUTs son ortogonales por construcción (una función no llama a otra). Property tests cross-SUT añadirían complejidad sin invariante adicional clara.
9. **Catálogo cerrado de mensajes** — `INV-ParserAlwaysSpanishMessage` afirma que el output pertenece a un catálogo cerrado de strings. El test usa `expect(out).toBeOneOf(KNOWN_MESSAGES)` (custom matcher) para que añadir un nuevo mensaje al catálogo sin actualizar el test produzca un fallo intencionado — drift-detection.
10. **Audit trail de fixes**: cualquier fix posterior al merge debe documentarse en Engram con `topic_key: bugfix/wallet-{sut}-{descripcion}`.

## §12 Glossary

- **SUT**: System Under Test — el código que el property test verifica.
- **INV-X**: Invariante numerada — propiedad universal del SUT.
- **REWRITE-espejo**: sub-pattern P3.X-P4.X cuando se crea constitución desde cero, copiando estructura de la última `*-CONSTITUTION.md`.
- **queryKey**: estructura que TanStack Query usa para identificar una query, en wagmi v2 sigue el shape `[scope, { address, functionName, args, chainId }]`.
- **Predicate**: función `(queryKey, address) => boolean` usada por `queryClient.setQueriesData({ predicate })` y `queryClient.invalidateQueries({ predicate })` para targeting selectivo.
- **Catálogo cerrado**: conjunto finito y conocido de strings que un parser puede retornar — facilita testing exhaustivo y prevent leakage de mensajes raw.
- **Stale read**: leer un valor del RPC que aún refleja el estado pre-tx por cache delay (Ronin: ~3s).
- **Optimistic cache update**: `setQueryData` invocado tras la confirmación del tx con el valor esperado, sin esperar el siguiente refetch.
- **Delayed invalidation**: `setTimeout` que dispara `invalidateQueries` tras el cache delay del RPC, asegurando reconciliación con el valor canonico.
