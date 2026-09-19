<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# Plan de pruebas — <funcionalidad o lanzamiento>

<Una o dos líneas: qué se está probando y por qué ahora.>

## Ámbito

| Dentro del ámbito | Fuera del ámbito |
|---|---|
| <módulos, flujos, contratos> | <exclusiones explícitas con motivo> |

## Capas de prueba

| Capa | Ejecutor | Objetivo | Comando |
|---|---|---|---|
| Unitarias | Vitest 4.1 (`--pool=forks`) | lógica del worker, hooks-bridge, shared | `npx vitest run` en el paquete |
| Contratos | Hardhat + viem | comportamiento Solidity, errores personalizados, eventos | `npx hardhat test` en `contracts/` |
| Fuzz / invariant | Foundry forge | contabilidad del vault, exactitud de fees, idempotencia de VRF | `forge test` / `forge invariant` en `contracts/` |
| E2E | Playwright | flujos críticos del usuario (SIWE → deposit → duel) | `npx playwright test` en `apps/web` |

## Criterios de entrada / salida

- **Entrada**: código fusionado en la rama de funcionalidad; CI lint + tsc verde.
- **Salida**: cada requisito mapeado tiene al menos una prueba pasando; no hay
  `.skip`/`.todo` sin un issue vinculado.

## Datos y fixtures de prueba

- Fixtures deterministas verificados en `__tests__/fixtures/` o construidos por
  factories — sin datos de producción reales.
- Los fixtures tipo secreto DEBEN usar solo formatos públicos documentados (ver
  tests de `secrets-guard`); nunca credenciales reales.
- Las pruebas de blockchain usan snapshots de Hardhat EDR (`loadFixture`) o un
  fork local; Ronin mainnet es solo lectura y nunca es el objetivo de pruebas
  destructivas.

## Cobertura y presupuestos de flaky

| Métrica | Presupuesto |
|---|---|
| Cobertura de líneas, código que mueve fondos (vault, matchmaking, operator) | ≥ 90% |
| Cobertura de líneas, código general | ≥ 80% |
| Pruebas flaky permitidas en CI | 0 — cuarentena y corrección, nunca reejecutar a ciegas |
| Puntuación de mutación, puntos críticos financieros (Stryker nocturno) | > 80% |

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| <comportamiento WS dependiente del tiempo> | fake timers, shared WS harness, waits explícitos |
| <límites de tasa de RPC durante integración> | lecturas en lote, circuit-breaker mocks en capa unitaria |
| <comportamiento de reorg no cubierto> | reejecutar pruebas unitarias con fixtures de bloques deterministas |

## Firma de aprobación

- Autor: <nombre> — fecha: <AAAA-MM-DD>
- Revisor: <nombre> — veredicto: <aprobado / cambios solicitados>