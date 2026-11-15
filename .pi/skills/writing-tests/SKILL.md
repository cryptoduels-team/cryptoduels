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
   Ejemplo `parseAmount`: vacío, espacios, no numérico, negativo, cero, precisión sub-unidad, máximo exacto,
   por encima de `uint256`, separador local → 9 clases, no 40 valores.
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
```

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

## 7. Referencias

- `docs/testing/TESTING-GUIDELINES.md` — norma vinculante (T1–T12, §4 tabla de tiers, §5 taxonomía de costuras).
- Primo, *Cómo evitamos que el AI slop arruine nuestros tests* — https://www.primo.la/blog/como-evitamos-que-el-ai-slop-arruine-nuestros-tests
- Guillermo Rauch, *Write tests. Not too many. Mostly integration.* (2016).
- Kent C. Dodds, *Write tests* — https://kentcdodds.com/blog/write-tests
- Google Testing Blog, *Change-Detector Tests Considered Harmful* — https://testing.googleblog.com/2015/01/testing-on-toilet-change-detector-tests.html
- Google Testing Blog, *Test Behavior, Not Implementation* — https://testing.googleblog.com/2013/08/testing-on-toilet-test-behavior-not.html

## 8. Lint de tests — Biome 2.6.2+ (reglas nursery → stable)

Biome 2.6.2 movió 59 reglas de `nursery` a `stable`, incluyendo 10 específicas de tests que aplican directo al estándar anti-slop de CryptoDuels. Todas estas reglas son `error` (no `warn`): violarlas es un fallo de hygiene gate.

| Regla | Qué prohíbe | Por qué importa |
|---|---|---|
| `useExpect` | `assert`, `should`, `chai-style` | Unificar a `expect()` — más legible, mejor diff |
| `noIdenticalTestTitle` | Tests con el mismo `it(...)` título dentro del mismo `describe` | Cambiar un título sin renombrar el otro genera duplicados silenciosos |
| `noConditionalExpect` | `expect` dentro de `if` sin `else` o `throw` | El test no detecta la rama que no entra al `if` |
| `noUnusedExpectingValues` | `expect(x)` sin método de aserción (`expect(x).toBe(...)`) | El test no aserta nada — tautología compilable |
| `useValidTestTitle` | Títulos que no describen el comportamiento (ej. `it('test', ...)` `it('1', ...)`) | El título es el mensaje cuando falla: debe ser descriptivo |
| `noTestPrefix` | `it('test ...')`, `it('should ...')`, `it('test ...')` | Prefijos vacíos; el título debe describir la regla, no anunciar que es un test |
| `useConsistentTestIt` | Mezclar `it` y `test` en el mismo archivo/proyecto | Consistencia — Biome fuerza uno u otro por configuración |
| `noSkippedTests` | `it.skip`, `describe.skip` | Ningún test `skip` sobrevive a `pnpm test:hygiene` — solo se permite `skip` con motivo en comentario |
| `noFocusedTests` | `it.only`, `describe.only` | `only` que se escapa a main es un test que no debería estar ahí |
| `noDuplicateTitle` | (similar a `noIdenticalTestTitle`, aplica a scope cruzado) | Duplicación accidental de cobertura |

**Fuente**: [biomejs/biome@2.6.2 release notes](https://github.com/biomejs/biome/releases) — rules that moved from nursery to stable.

### Integración con CryptoDuels

El gate `pnpm test:hygiene` ya filtra por archivos (`**/*.test.ts`), así que estas reglas de Biome operan como **primera línea de detección**: el linter captura el patrón en segundos, antes de que el test se ejecute. El pipeline recomendado es:

1. `pnpm lint` → Biome catches `noSkippedTests`, `noIdenticalTestTitle`, `noConditionalExpect`, etc.
2. `pnpm test:hygiene` → Biome test-hygiene rules (mock detection, body size, missing assertions)
3. `pnpm --filter <pkg> test:run` → ejecución real

La sinergia es aditiva: Biome lint rules detectan patrones anti-slop estructurales; test-hygiene detecta patrones de mocking y estructura de aserciones. Juntos forman una red de detección en tres capas.

**Nota de migration**: al actualizar Biome a 2.6.2+, las reglas que antes eran `nursery` (no reportadas) pasan a ser `error`. El primer `pnpm lint` tras la actualización generará errores reales. Solución: corregirlos con `pnpm lint:fix` o manualmente. No se pueden ignorar — un error de linter es un fallo de hygiene gate.

## 9. Vitest 5.1.0 (2026-11)

Vitest 5.1.0 introduce features relevantes para las convenciones de CryptoDuels:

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

### Fake timers para `node:timers` y `node:timers/promise`

Vitest 5.1.0 extiende el fake-timer system para cubrir `node:timers` y `node:timers/promise` (además de `timers` global ya soportado):

```ts
vi.useFakeTimers();
// Ahora cubre: import { setTimeout } from 'node:timers';
// También: import { setTimeout } from 'node:timers/promise';
```

**Uso en CryptoDuels**: el §3 prohíbe `setTimeout` para sincronizar tests. Con fake timers, la sincronización es determinista. Asegurarse de restaurar timers en `afterEach`.

**Fuente**: [vitest-dev/vitest v5.1.0 release](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0)

## 10. ioredis-mock — status confirmado

El §3 ya lo prohíbe explícitamente. La razón de la prohibición está confirmada: ioredis-mock fue **deprecado upstream** por la comunidad ioredis y diverge del comportamiento wire real, especialmente en:

- Semántica de Lua scripts (no ejecuta el script real)
- Concurrencia (single-threaded, no reproduce race conditions)
- Tipos de dato complejos (Geo, Streams, Pub/Sub)

**Sustituto ya en el repo**: el tier wire (`*.wire.test.ts`) con Redis real via Memurai (DB 15, `maxWorkers: 1`). Si un test de integración necesita Redis, migra a wire. Si el test es unitario (lógica pura sin I/O), el Redis no es parte del scope.

> ⚠️ **Cuidado**: si el package.json aún lista `ioredis-mock` como dependency o devDependency, **no es un error de hygiene** — puede ser una dependencia transitive o legacy. Lo que importa es que NINGÚN archivo de test lo use.
