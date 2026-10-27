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

## 7. Referencias

- `docs/testing/TESTING-GUIDELINES.md` — norma vinculante (T1–T12, §4 tabla de tiers, §5 taxonomía de costuras).
- Primo, *Cómo evitamos que el AI slop arruine nuestros tests* — https://www.primo.la/blog/como-evitamos-que-el-ai-slop-arruine-nuestros-tests
- Guillermo Rauch, *Write tests. Not too many. Mostly integration.* (2016).
- Kent C. Dodds, *Write tests* — https://kentcdodds.com/blog/write-tests
- Google Testing Blog, *Change-Detector Tests Considered Harmful* — https://testing.googleblog.com/2015/01/testing-on-toilet-change-detector-tests.html
- Google Testing Blog, *Test Behavior, Not Implementation* — https://testing.googleblog.com/2013/08/testing-on-toilet-test-behavior-not.html
