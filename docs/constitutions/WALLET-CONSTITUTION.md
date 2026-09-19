# WALLET Constitution

> Currency: verified against codebase 2026-09-16.

> Spec ejecutable de los 3 SUTs del dominio `web/wallet` —
> `WalletQueryPredicates`, `WalletErrorParsers`, `AmountInputValidator`.
> Patrón P4.2 (REWRITE-espejo de CHESS-CONSTITUTION): 8 INV-X distribuidos sobre 3 SUTs
> (originalmente 7; el 8º — `INV-AllowancePredicateContractAndSpenderAuthority` — se
> añadió en R1 del enterprise review tras detectar un gap de aislamiento cross-contract).
> Fila P4 del TDD-ROADMAP — primer dominio frontend bajo property-grade.

## §1 Invariantes formales — 8 INV-X distribuidos

| ID | SUT | Invariante | Por qué importa |
|----|-----|------------|-----------------|
| INV-PredicateRejectsGarbage | WalletQueryPredicates | Para CUALQUIER queryKey malformado (no-array, length < 2, scope distinto de `'readContract'`, params nulo, params no-objeto, params sin `functionName`/`args`/`address`), los 3 predicates retornan `false` sin lanzar | Fund-safety por defensa: si un predicate lanzara o retornara `true` ante input garbage, una invalidación masiva podría matchear queries no relacionadas (`simulateContract`, `useReadContracts`, otros scopes con misma shape) y producir refetches espurios o, peor, sobrescribir cache de otra query con `setQueriesData` |
| INV-PlayerBalancePredicateAndAuthority | WalletQueryPredicates | `isPlayerBalanceQuery(qk, player)` retorna `true` SI Y SOLO SI las 3 condiciones se cumplen simultáneamente: `params.functionName === 'balances'` Y `params.address === VAULT_ADDRESS` Y `params.args[0] === player`. Cualquier mismatch en uno de los 3 ejes ⇒ `false` | Sin esta cota, una invalidación post-deposit podría matchear queries de otro contrato (USDC.balanceOf en lugar de Vault.balances), refetching contra el RPC y reintroduciendo el bug de stale read que motivó este código (Engram #397) |
| INV-AllowancePredicatePlayerIsolation | WalletQueryPredicates | `isAllowanceQuery(qk, owner)` retorna `true` SOLO si `params.args[0] === owner` exacto. Para CUALQUIER otra address `other ≠ owner`, retorna `false`. Ningún predicate matchea queries de otro jugador | Aislamiento entre cuentas: un usuario nunca debe poder afectar (vía optimistic update post-tx) el cache del jugador conectado en otra pestaña del mismo navegador. Esta es la primera línea de aislamiento en multi-account |
| INV-AllowancePredicateContractAndSpenderAuthority | WalletQueryPredicates | `isAllowanceQuery(qk, owner)` retorna `true` SI Y SOLO SI las 3 condiciones se cumplen simultáneamente: `params.address === USDC_ADDRESS` (eje contrato) Y `params.args[0] === owner` (eje propietario) Y `params.args[1] === VAULT_ADDRESS` (eje spender) | Aislamiento cross-contract + cross-spender: sin la verificación del spender, una invalidación tras deposit en el Vault matchearía allowance queries hacia OTROS spenders del mismo USDC owner (e.g., un router DEX). Sin la verificación del contract-address, una allowance hacia OTRO ERC-20 con la misma signatura matchearía y se sobrescribiría con `setQueriesData`. Añadido en R1 del enterprise review tras detección cross-model |
| INV-ParserAlwaysSpanishMessage | WalletErrorParsers | Para CUALQUIER input `unknown` (`null`, `undefined`, `string`, `number`, `Error` con mensaje arbitrario, objeto plano), `parseWriteError(x)` y `parseWithdrawError(x)` retornan un string no-vacío (length > 0) que pertenece al catálogo cerrado de mensajes RAE-en-español documentado | UX: el parser es la última frontera entre stack traces de viem/wagmi y la pantalla del usuario. Si retornara un valor falsy o el mensaje raw del Error, expondríamos detalles internos (gas estimation errors, inner revert encoding) que el usuario no puede accionar |
| INV-ParserCriticalCodeMapping | WalletErrorParsers | Para Error cuyo `message` contiene cada uno de los discriminadores (`User rejected`, `user rejected`, `insufficient funds`, `InsufficientBalance`, `PlayerInDuel`, `reverted`), el parser retorna el mensaje exacto del catálogo correspondiente. Match es por `String.prototype.includes` (sub-string) y respeta el orden de prioridad documentado **custom-errors-before-generic-reverted**: cancelación > funds > InsufficientBalance > PlayerInDuel > reverted (genérico). Cuando un mensaje real-world contiene SIMULTÁNEAMENTE `reverted` Y un custom error, el parser pica el específico, no el genérico (split en 2 it() — branch-coverage-property-test-gap aplicado) | Determinismo y trazabilidad: los soporte/usuarios deben poder copiar el mensaje y mapearlo a la causa raíz sin ambigüedad. **Regression guard de R1**: el orden original (con `reverted` antes de los custom errors) hacía que real viem errors — que contienen ambos strings — devolvieran `'Transacción revertida'` o el raw `'Contrato rechazó: PlayerInDuel()'` en vez del mensaje específico, ocultando estado accionable al usuario y a los logs |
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

| INV-X | Archivo | it() title (anchor — drift-resistant, match exacto vía grep) | Razón del split |
|-------|---------|-------------------------------------------------------------|------------------|
| INV-PredicateRejectsGarbage | `wallet-query-predicates.property.test.ts` | `INV-PredicateRejectsGarbage — los 3 predicates retornan false sin throw para cualquier queryKey malformado` | Cubre garbage shape (no-array, length<2, scope ≠ readContract, params no-objeto, sin functionName/args) |
| INV-PlayerBalancePredicateAndAuthority | `wallet-query-predicates.property.test.ts` | `INV-PlayerBalancePredicateAndAuthority — true SI Y SOLO SI functionName=balances Y address=VAULT Y args[0]=player` | Cubre el AND exacto de los 3 ejes |
| INV-AllowancePredicatePlayerIsolation | `wallet-query-predicates.property.test.ts` | `INV-AllowancePredicatePlayerIsolation — args[0] ≠ owner ⇒ false (aislamiento entre cuentas)` | Aislamiento cross-account |
| INV-AllowancePredicateContractAndSpenderAuthority | `wallet-query-predicates.property.test.ts` | `INV-AllowancePredicateContractAndSpenderAuthority — true SI Y SOLO SI address=USDC Y args[0]=owner Y args[1]=VAULT` | Aislamiento cross-contract + cross-spender (añadido en R1) |
| INV-ParserAlwaysSpanishMessage | `wallet-error-parsers.property.test.ts` | `INV-ParserAlwaysSpanishMessage — ambos parsers retornan string del catálogo para cualquier input arbitrario` | Catálogo cerrado verificado vía helper `isCatalogedWriteMessage`/`isCatalogedWithdrawMessage` |
| INV-ParserCriticalCodeMapping (single) | `wallet-error-parsers.property.test.ts` | `INV-ParserCriticalCodeMapping — Error con discriminador conocido mapea al mensaje exacto del catálogo` | Single-discriminator cases con padding alfabeto seguro |
| INV-ParserCriticalCodeMapping (overlap) | `wallet-error-parsers.property.test.ts` | `INV-ParserCriticalCodeMapping — overlap: mensaje con custom error + reverted devuelve mensaje específico, no genérico` | Branch-coverage-property-test-gap split: el reorder de prioridad se verifica con mensajes que contienen AMBOS discriminadores (regression guard de R1) |
| INV-AmountInputAcceptsValid | `amount-validator.property.test.ts` | `INV-AmountInputAcceptsValid — strings con dígitos + ≤1 punto + ≤2 decimales pasan` | Branch acepta |
| INV-AmountInputRejectsInvalid | `amount-validator.property.test.ts` | `INV-AmountInputRejectsInvalid — letras, 3+ decimales, signos, notación científica fallan` | Branch rechaza |

Total: 8 INV-X / 9 it() blocks distribuidos sobre 3 SUTs (4-2-2). Distribución revisada en R1 del enterprise review. Anchor por **nombre del `it()` block** (drift-resistant — los nombres son estables y matchean 1:1 con `it(...)` titles via grep).

## §11 Decision log

1. **Sub-pattern REWRITE-espejo (no ENRICH)** — primer dominio frontend, no había constitución previa para `web/wallet`. Espejo directo de CHESS-CONSTITUTION (P4.1).
2. **3 SUTs en distribución 4-2-2** — los predicates (3 funciones) se agrupan por compartir el queryKey shape (ahora con 4 INV-X tras añadir `ContractAndSpenderAuthority` en R1); los parsers (2 funciones) se agrupan por catálogo común; el validator (1 función) es atómico.
3. **Hooks NO entran en el property layer** — `useDepositFlow`, `useWithdrawFlow`, `useUsdcBalance`, `usePlayerBalance` son composiciones React + wagmi; el ROI de property test sería bajo vs el coste de mockear toda la infra. Las invariantes profundas viven en las funciones puras que los hooks consumen.
4. **`AmountInput.tsx` regex extraída a archivo lib** — la regex era inline en el handler del componente; extraerla a `amount-validator.ts` no cambia comportamiento (verificado por example test post-extracción) y la hace property-testeable.
5. **`numRuns: 25`** (10 en el overlap split por tener pool finito de 2 casos) — consistente con P3.1-P4.1.
6. **No mutation testing en P4.2** — diferido (mismo razonamiento que P3.X+P4.1).
7. **`fast-check` añadido como devDep explícito** — el monorepo usa `shamefully-hoist=true`, así que `fast-check` ya resolvía transitivamente. Aún así se declara explícito en `apps/web/package.json` (Apple/MS/Google standard).
8. **No invariante cross-SUT** — los 3 SUTs son ortogonales por construcción.
9. **Catálogo cerrado de mensajes** — `INV-ParserAlwaysSpanishMessage` afirma que el output pertenece a un catálogo cerrado. El test usa los helpers `isCatalogedWriteMessage(s)` (que verifica `KNOWN_WRITE_MESSAGES.includes(s)` o `s.startsWith('Contrato rechazó: ')`) e `isCatalogedWithdrawMessage(s)` (verifica `KNOWN_WITHDRAW_MESSAGES.includes(s)`). Añadir un mensaje al catálogo sin actualizar la lista produce un fallo intencionado — drift-detection.
10. **Reorder de prioridad de discriminadores en `parse-errors.ts`** (R1 enterprise review) — el orden original tenía `reverted` antes de los custom errors `InsufficientBalance`/`PlayerInDuel`. Real viem errors contienen ambos strings, así que `reverted` ganaba siempre y el usuario veía `'Transacción revertida'` o el raw `'Contrato rechazó: PlayerInDuel()'` en vez del mensaje específico. Reorden correcto: `User rejected → insufficient funds → InsufficientBalance → PlayerInDuel → reverted`. Cubierto por nuevo it() block "overlap" en `wallet-error-parsers.property.test.ts`.
11. **Endurecimiento de query predicates** (R1 enterprise review) — los 3 predicates ahora verifican: (a) `queryKey[0] === 'readContract'` (cierre del scope, evita matchear `simulateContract`/`useReadContracts`), (b) `params.address === USDC_ADDRESS` para `isUsdcBalanceQuery` y `isAllowanceQuery` (cierre cross-contract), y (c) `params.args[1] === VAULT_ADDRESS` para `isAllowanceQuery` (cierre cross-spender). Añadidas vía helper privado `isReadContractParams(qk)` para deduplicar la guard común. Nuevo `INV-AllowancePredicateContractAndSpenderAuthority` codifica el contrato.
12. **Empty-string guard documental** (`isValidAmountInput`): el regex `/^\d*\.?\d{0,2}$/` ya matchea el empty string (`\d*` y `\d{0,2}` aceptan 0 chars). El early return `if (raw === '') return true` es **redundante** pero **decisión deliberada de legibilidad** — la rama explícita documenta el caso "campo borrado" sin obligar al lector a verificar la propiedad del regex.
13. **Lone dot y leading zeros aceptados a nivel keystroke** — `isValidAmountInput('.')` y `isValidAmountInput('00100')` retornan `true`. Es deliberado: el validator gobierna lo que el campo PUEDE tener mientras el usuario teclea (`'.'` es estado intermedio antes de tipear el primer decimal; `'00100'` se normaliza a 100 en `parseUnits`). La validación económica (`amount > 0`, `amount <= balance`) ocurre en submit-time fuera de scope del SUT.
14. **vi.mock factory: variables top-level no accesibles** — vitest hoistea `vi.mock(...)` al top del archivo, así que constantes declaradas con `const FOO = '...'` arriba del `vi.mock` no son visibles dentro del factory (`ReferenceError: Cannot access 'FOO' before initialization`). Convención: declarar el valor literal inline dentro del factory; si necesita reuso, declarar en TWO lugares (factory + constante separada para los tests). Patrón aplicado en `usePlayerBalance.test.ts`.
15. **Audit trail de fixes**: cualquier fix posterior al merge debe documentarse en Engram con `topic_key: bugfix/wallet-{sut}-{descripcion}`.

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
