---
name: writing-tests
description: Metodología para escribir y refactorizar los tests de CryptoDuels con el estándar anti-slop — elegir el tier correcto, minimizar mocks, particionar inputs en clases de equivalencia, filtrar tests inútiles y probar que el test puede fallar. Usar al escribir cualquier test nuevo, al revisar tests generados por agentes o al migrar una suite existente.
trigger: "cuando escribas o refactorices tests, elijas el tipo/tier de test, o revises tests generados por IA"
scope: shared
auto_invoke:
  - "escribir un test nuevo"
  - "refactorizar tests existentes"
  - "revisar tests generados por un agente"
  - "decidir si un test debe ser unitario, de integración o E2E"
  - "eliminar mocks de storage o de módulos propios"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
verified: 2026-11-17
---

# Writing tests — estándar anti-slop

**La norma vive en `docs/testing/TESTING-GUIDELINES.md`** (reglas T1–T12). Esta skill es el *cómo* operativo.
Si hay conflicto entre esta skill y la guía, gana la guía. El gate determinista es
`scripts/check-test-hygiene.mjs` (`pnpm test:hygiene`).

## 0. La regla única

> **Ejercitar el nivel más alto que puede observar el comportamiento, con la mínima cantidad de mocks posible.**

Un mock en la frontera equivocada es una mentira que compila: el test sigue verde mientras el producto se rompe.
Cada mock es una afirmación sobre cómo interactúan dos componentes; si esa afirmación sustituye al producto, el
test no prueba nada.

## 1. Flujo obligatorio antes de escribir una línea

1. **Enumerar las reglas** que introduce el cambio, una frase cada una. Sin reglas no hay tests, hay relleno.
2. **Elegir el tier** con la tabla de §2 (es una propiedad del código, no una preferencia).
3. **Particionar los inputs** en clases de equivalencia donde el sistema se comporta igual. Un test por clase (T7).
   Clases obligatorias para dinero (USDC 6 decimales, `parseUnits(valor, 6)`): cero, sub-unidad
   (`1n` = 0.000001 USDC), wager normal (`10_000_000n` = 10 USDC), máximo exacto de `uint256`, uno por encima
   de `uint256`, fracción que redondea hacia abajo. Para `feeBps`: `0` (sin fee), `1` (mínimo no-cero),
   `250` (el fee real del producto), `9999` (casi todo el pozo), `10000` (todo el pozo: comprobar en el contrato
   si es legal o revert) y `>10000` (boundary de validación).
   Ejemplo `parseAmount` (el de la guía): vacío, espacios, no numérico, negativo, cero, precisión sub-unidad,
   máximo exacto, por encima de `uint256`, separador local → 9 clases, no 40 valores.
4. **Filtrar cada test candidato** (T8). Preguntas que hay que poder responder:
   - ¿Qué edición del código de producción lo haría fallar? Nombra archivo y edición.
   - ¿Esa edición es un bug o un refactor legal? Si es legal, el test es change detector: bórralo o reescríbelo.
   - ¿Ya hay un test de nivel superior que falla con esa edición? Entonces es un duplicado.
   - Si falla, ¿quién se entera y qué hace? Si nadie, no compra nada.
5. **Escribir el test**: cuerpo de 30–45 líneas, DAMP, datos inline, nombre que describe la regla.
6. **Romper el producto a mano**: hacer la edición del punto 4, verlo rojo, revertir (T9).

Sin los pasos 1–4 el resultado es exactamente el slop que esta skill existe para evitar.

## 2. Tier por zona

| Zona | Lógica pura (sin I/O) | Con estado | Feature completo | Browser |
|---|---|---|---|---|
| `packages/shared` | unit, sin mocks, `it.each` si el cuerpo es idéntico | — | — | — |
| `apps/worker` | unit (`*.test.ts`) | **wire** (`*.wire.test.ts`, Redis real, DB 15, `maxWorkers: 1`) | wire + fork de cadena | — |
| `apps/web` | unit de helpers puros | componente/página con provider tree real | Playwright (`e2e/`), money path (`e2e-integration/`) | Playwright |
| `contracts` | — | contrato en EVM real (Hardhat/Foundry) | invariantes Foundry | E2E desde web |

Comandos:

```bash
pnpm --filter worker test:run            # unit worker
pnpm --filter worker test:integration    # wire tier (Redis real; requiere Memurai/Redis local)
pnpm --filter worker test:golden
pnpm --filter web test:run               # componente/página (jsdom)
pnpm --filter web test:e2e               # Playwright
pnpm --filter contracts test             # Hardhat
pnpm test:hygiene                        # gate de esta skill
pnpm test:mutation:worker                # Stryker (tier mutación, §10)
pnpm test:mutation:web
```

Tiers de la guía §4 que no se repiten arriba: **golden** (fixtures pinneados de decoders/payloads,
`apps/worker/tests/golden/`) y **load/soak** (k6, `tests/load/ws-matchmaking.ts`).

## 3. Prohibiciones duras y su sustituto

| Prohibido | Por qué | Sustituto correcto |
|---|---|---|
| `vi.mock('ioredis')`, `vi.mock('viem')`, `vi.mock('@/shared/lib/env')`, `vi.mock('../logger.js')` | Sustituye al producto por una afirmación | Redis real en `*.wire.test.ts`; env por `process.env` antes del import; logger por sink capturado o no asertar logs |
| Cualquier `vi.mock` de un id que resuelve dentro de `apps/*/src` o `packages/*/src` | Acopla el test a la implementación y miente sobre la integración | Fachada en producción (inyectar cliente/clock/logger) + fake en el borde |
| Fake de Redis escrito a mano | Reimplementa semántica de Redis 8; no reproduce concurrencia ni Lua | Redis real |
| `ioredis-mock` | Deprecado upstream y divergente del wire | Redis real |
| `expect(spy).toHaveBeenCalled*` como única aserción | Change detector | Asertar el efecto observable (fila, evento, balance, frame WS) |
| `vi.mock('useAccount')`, `vi.mock('@/wallet/hooks/*')` | Rompe la integración wallet↔UI | EIP-1193 fake inyectado en un Wagmi config real |
| `setTimeout` para sincronizar | Test lento y flaky | fake timers / web-first assertions / esperar el evento |

Regla de oro: **se sustituye el borde del sistema (socket, HTTP, EIP-1193, `fs`, reloj, aleatoriedad), nunca el
medio.** Si no puedes sustituirlo en el borde, falta una costura en producción: añádela (es la misma que permite
correr contra Redis real y contra un fork).

## 4. Antes / después (worker, money path)

Mal — cuatro mocks, aserciones sobre la forma de las llamadas, tres comportamientos en un test:

```ts
it('resuelve un duelo y paga al ganador', async () => {
  const redis = { set: vi.fn(), get: vi.fn().mockResolvedValue('pending') };
  const wallet = { sendTransaction: vi.fn().mockResolvedValue('0xabc') };
  await resolveDuel({ redis, wallet, logger }, duelId);
  expect(redis.set).toHaveBeenCalledWith(`duel:${duelId}`, 'resolved');
  expect(wallet.sendTransaction).toHaveBeenCalledTimes(1);
});
```

Bien — Redis real, fork real, un test por regla:

```ts
it('paga al ganador el pozo menos el fee', async () => {
  const duel = await seedResolvedDuel({ wager: 10_000_000n, feeBps: 250 });
  await resolveDuel(ctx, duel.id);
  expect(await usdc.balanceOf(duel.winner)).toBe(9_750_000n);
});

it('es idempotente al repetir la misma resolución', async () => {
  const duel = await seedResolvedDuel({ wager: 10_000_000n, feeBps: 250 });
  await resolveDuel(ctx, duel.id);
  await resolveDuel(ctx, duel.id);
  expect(await usdc.balanceOf(duel.winner)).toBe(9_750_000n);
});

it('deja el duelo pendiente y no paga si el operador revierte', async () => {
  const duel = await seedResolvedDuel({ wager: 10_000_000n, feeBps: 250 });
  await drainOperatorBalance(ctx);
  await expect(resolveDuel(ctx, duel.id)).rejects.toThrow(OperatorUnderfunded);
  expect(await redis.hget(`duel:${duel.id}`, 'status')).toBe('pending');
  expect(await usdc.balanceOf(duel.winner)).toBe(0n);
});
```

## 5. Checklist de cierre (obligatorio antes de decir "test terminado")

- [ ] Cada regla del cambio tiene su test, y cada test nombra una regla.
- [ ] Tier elegido por la tabla de §2, no por costumbre.
- [ ] Cero mocks de módulos propios, storage, logger o cadena.
- [ ] Cuerpo ≤ 45 líneas; datos inline; ninguna aserción escondida en un helper.
- [ ] Asertados todos los efectos observables de la regla (valor, estado, evento, y "no pasó nada" cuando aplica).
- [ ] El test falla si rompo el producto a mano (probado, no supuesto).
- [ ] Si es money path (`contracts/`, Vault, GameResolver): mutación ≥75% verificada con `pnpm test:mutation:*`
      en una toolchain Post-10.1.0 (§10).
- [ ] Nada de `skip`, `todo`, `setTimeout`, reloj real ni aleatoriedad sin semilla.
- [ ] `pnpm test:hygiene` sin violaciones nuevas.
- [ ] Si es money path, existe además el caso de idempotencia y el de fallo con estado intacto.

## 6. Errores frecuentes de agentes (y su corrección)

1. **Mockear todo lo que se mueve** para que compile rápido → elegir tier alto y pagar el setup una vez.
2. **Un mega-test** que cubre cinco reglas → dividir; si el setup se comparte, inyectarlo, no mutarlo.
3. **DRY en los datos** (constantes/helpers que ocultan el caso) → DAMP, datos inline.
4. **Aserciones de llamada** porque son fáciles → aserciones de efecto.
5. **Test que no puede fallar** (tautología, `toBeDefined`, catch que se come el error) → borrar o reescribir.
6. **Consistencia con tests históricos malos** → la guía gana; el test viejo se migra, no se copia.
7. **Declarar verde sin ejecutar** → ejecutar el comando y pegar la salida real.
8. **Aserción condicional** (`if (calls.length > 0) expect(...)`) → el guard convierte un
   fallo en un silencio: si la ruta no se ejecuta, el test pasa. Se escribe la
   precondición como aserción (`expect(calls.length).toBeGreaterThan(0)`) y luego el
   efecto. Misma familia que el «guard que no falla» de
   `docs/escaped-defects.md` entrada 2, visto dos veces en el review de PR #1704 —
   `vrf-oracle.ts` devolvía `undefined` sin decir nada y `oracle-service.test.ts`
   saltaba la aserción de `estimateGas`.
9. **Cap de contador por encima del RED baseline** → el umbral nace del bug puesto: se
   mide cuántas veces ocurre el efecto con el defecto reintroducido y el cap se fija por
   debajo, con margen. Un `toBeLessThan(10)` sobre un defecto que ya produce 6 no
   puede fallar (`apps/web/src/queue/useQueueEntry.test.ts`, QE.18; las otras dos trampas
   del mismo harness, en `react-component-testing` §5).

## 7. Referencias

- `docs/testing/TESTING-GUIDELINES.md` — norma vinculante (T1–T12, §4 tabla de tiers, §5 taxonomía de costuras).
- Primo, *Cómo evitamos que el AI slop arruine nuestros tests* — https://www.primo.la/blog/como-evitamos-que-el-ai-slop-arruine-nuestros-tests
- Guillermo Rauch, *Write tests. Not too many. Mostly integration.* (2016).
- Kent C. Dodds, *Write tests* — https://kentcdodds.com/blog/write-tests
- Google Testing Blog, *Change-Detector Tests Considered Harmful* — https://testing.googleblog.com/2015/01/testing-on-toilet-change-detector-tests.html
- Google Testing Blog, *Test Behavior, Not Implementation* — https://testing.googleblog.com/2013/08/testing-on-toilet-test-behavior-not.html

## 8. Lint de tests — Biome 2.6.6 (qué está activo de verdad)

Estado verificado en este repo: `@biomejs/biome` 2.6.6 ([package.json:9](../../../package.json)) y
`biome.json` declara solo los dominios `next`, `react`, `playwright` y `project` ([biome.json:63-68](../../../biome.json)),
sin bloque `linter.nursery`.

**Consecuencia operativa: no des por hecho que `pnpm lint` cubre tests.** `biome.json` no activa el dominio
`test` ni `linter.nursery`, y las reglas de test que Biome etiqueta como dominio `test` no corren sin él. Las
tres promocionadas a `suspicious` (recommended) son las únicas que podrían estar activas por grupo; no lo
asumas: la comprobación es `pnpm lint` sobre un archivo con `it.only` y mirar la salida.

Lo que Biome 2.6.2 sí hizo (59 reglas `nursery` → stable, [PR #12108](https://github.com/biomejs/biome/pull/12108)):

| Regla | Grupo destino | Severidad |
|---|---|---|
| `noConditionalExpect`, `useExpect` | `suspicious` | error |
| `noIdenticalTestTitle` | `suspicious` (recommended) | error |
| `useConsistentTestIt`, `useTestHooksInOrder`, `useTestHooksOnTop` | `style` | **information** |
| `noSkippedTests`, `noFocusedTests`, `useValidTestTitle`, `useExpectToContain`, `useCalledWith` | `test` domain (varias siguen `nursery` en 2.6.8) | nursery / según grupo |

Esas seis promociones **no** son diez reglas `error`: las de `style` entran con severidad `information` y las
demás siguen en `nursery`. Última release publicada: 2.6.8
([CHANGELOG](https://github.com/biomejs/biome/blob/main/packages/%40biomejs/biome/CHANGELOG.md)).

### Quién bloquea `.only` / `.skip` / `.todo` hoy

No es Biome. Es `scripts/check-skip-todo-markers.mjs`, invocado desde
[scripts/hooks/pre-commit.sh:129](../../../scripts/hooks/pre-commit.sh): `.only` falla siempre
([check-skip-todo-markers.mjs:109-116](../../../scripts/check-skip-todo-markers.mjs)) y `skip`/`todo` exigen
los marcadores `// BLOCKED-BY:` / `// TODO-SPEC:` documentados en `rules/testing.md`.

Pipeline real:

1. `scripts/check-skip-todo-markers.mjs` (pre-commit) → `.only`, `.skip`, `.todo` sin marcador.
2. `pnpm test:hygiene` → mocks prohibidos, cuerpos > 45/80 líneas, tests sin aserción (ratchet contra
   `scripts/test-hygiene-baseline.json`).
3. `pnpm --filter <pkg> test:run` → ejecución real.

Si quieres que Biome cubra también lo estructural, la palanca es añadir `"test": "recommended"` a
`linter.domains` — cambio de configuración, fuera del alcance de esta skill, y aparecerán violaciones nuevas.

## 9. Vitest 5.1 (stable 5.1.1, Nov 2026)

Vitest 5.1.0 introduce features relevantes para las convenciones de CryptoDuels. La stable actual
es [5.1.1](https://github.com/vitest-dev/vitest/releases/tag/v5.1.1) (2026-11-17), parche sobre 5.1.0 sin
cambios de comportamiento que afecten a esta skill; el repo fija `^5.1.0` en los tres paquetes, que
resuelve a 5.1.x.

### `--last-failed` y `--since-last-run`

Flags de CLI que permiten ejecutar solo los tests que fallaron en la última carrera o que cambiaron desde la última carrera:

```bash
# Solo los tests que fallaron la última vez
pnpm vitest run --last-failed

# Solo tests cambiados desde el último commit (o carrera)
pnpm vitest run --since-last-run
```

**Uso en CryptoDuels**:
- Pre-commit: `pnpm vitest run --last-failed` para que los fallos previos se corrigan rápido.
- CI incremental: solo tests del paquete modificado (cuando `pnpm --filter <pkg> test:run` no es suficiente para detectar cambios indirectos).

### `vi.waitFor` con `message` option

La versión 5.1.0 añade una opción `message` a `vi.waitFor`, que se muestra en el error cuando la espera se agota:

```ts
// Antes: mensaje genérico si waitFor falla
await vi.waitFor(() => expect(balance).toBe(expected));

// Ahora: mensaje descriptivo en el fallo
await vi.waitFor(
  () => expect(await player.balance()).toBe(expected),
  { message: 'balance debería ser X después de resolver el duelo' }
);
```

**Uso en CryptoDuels**: siempre que `vi.waitFor` se usa para esperar un efecto observable (balance, estado WS, frame), incluir un `message` claro describe el *por qué* del espera.

### `attempts()` por test

Vitest 5.1.0 añade `test.attempts(n)` (y `it.attempts`) para reintentar un test fallido hasta `n`
attempts ([v5.1.0 release](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0)).

**Uso en CryptoDuels**: no usar `attempts` para volver verde un test que falla — contradice el §6.5
(test que no puede fallar / fallo silenciado): un test que falla en el intento 1 y pasa en el 2 está
ocultando un flake o un bug. T9 (romper el producto a mano) exige rojo en el **primer** intento. Si una
suite legítima lo necesita (no determinismo ajeno al producto, p. ej. orden de eventos en wire tier),
documentarlo en el test y nunca subir `n` para amortiguar un fallo real.

### Fake timers para `node:timers` y `node:timers/promise`

Vitest 5.1.0 extiende el fake-timer system para cubrir `node:timers` y `node:timers/promise` (además de `timers` global ya soportado):

```ts
vi.useFakeTimers();
// Ahora cubre: import { setTimeout } from 'node:timers';
// También: import { setTimeout } from 'node:timers/promise';
```

**Uso en CryptoDuels**: el §3 prohíbe `setTimeout` para sincronizar tests. Con fake timers, la sincronización es determinista. Asegurarse de restaurar timers en `afterEach`.

**Fuente**: [vitest-dev/vitest v5.1.0 release](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0)

## 10. Mutación — cuándo es parte de "test terminado"

`rules/testing.md:16` exige mutación ≥75% en la lógica financiera crítica (Vault, GameResolver) como gate de
CI, no de pre-commit. Comandos: `pnpm test:mutation:worker` / `pnpm test:mutation:web` ([package.json:47-48](../../../package.json)),
que ejecutan `stryker run` por paquete ([apps/worker/package.json:22](../../../apps/worker/package.json)).
Pin: `@stryker-mutator/core` y `vitest-runner` `^10.1.1`.

Dos consecuencias para el método de esta skill:

- **T9 primero, Stryker después.** Cada test nuevo se rompe a mano (una edición, verlo rojo, revertir). Stryker
  extiende esa prueba al diff completo y es donde aparece el mutante equivalente: excluirlo con justificación
  escrita, nunca bajando el umbral.
- **No reutilices un score anterior a 10.1.0.** En `vitest-runner` < 10.1.0 un fallo de recolección de tests se
  reportaba como mutante superviviente, así que el score estaba inflado
  ([#6269](https://github.com/stryker-mutator/stryker-js/pull/6269)); 10.1.0 también añade soporte de Vitest 5
  ([#6214](https://github.com/stryker-mutator/stryker-js/pull/6214)), que es el pin de este repo. Recalcular la
  baseline antes de gatear 75%.

Detalle de tooling (config, thresholds por zona, mutadores): `test-driven-development/references/mutation-testing.md`.
Esta skill solo decide cuándo entra en el checklist de cierre.

## 11. ioredis-mock — status confirmado

El §3 ya lo prohíbe explícitamente. La razón de la prohibición está confirmada: ioredis-mock fue **deprecado upstream** por la comunidad ioredis y diverge del comportamiento wire real, especialmente en:

- Semántica de Lua scripts (no ejecuta el script real)
- Concurrencia (single-threaded, no reproduce race conditions)
- Tipos de dato complejos (Geo, Streams, Pub/Sub)

**Sustituto ya en el repo**: el tier wire (`*.wire.test.ts`) con Redis real via Memurai (DB 15, `maxWorkers: 1`). Si un test de integración necesita Redis, migra a wire. Si el test es unitario (lógica pura sin I/O), el Redis no es parte del scope.

> ⚠️ **Cuidado**: si el package.json aún lista `ioredis-mock` como dependency o devDependency, **no es un error de hygiene** — puede ser una dependencia transitive o legacy. Lo que importa es que NINGÚN archivo de test lo use.
