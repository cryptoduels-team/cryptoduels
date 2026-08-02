# BDD/Gherkin — Estado Global del Proyecto

## Resumen

| Estado | Escenarios Totales | Prioridad |
|--------|-------------------|-----------|
| 🔴 CRITICAL | ~380 | Auth, Wallet, Duel, Matchmaking, Blockchain |
| 🟡 IMPORTANT | ~180 | Game Resolution, WS Protocol |
| 🟢 NICE-TO-HAVE | ~70 | Monitoring, Reliability, Edge Cases |
| **TOTAL** | **~630** | |

## Fases por Prioridad

| Fase | Archivo | Domains | Est. | Priority |
|------|---------|---------|------|----------|
| 1 | [01-auth-wallet.md](./01-auth-wallet.md) | SIWE auth, sessions, deposit, withdraw, balance | ~80-100 | 🔴 CRITICAL |
| 2 | [02-duel-lifecycle.md](./02-duel-lifecycle.md) | Creation saga, state machine, resolution, cancel, inDuel | ~120-150 | 🔴 CRITICAL |
| 3 | [03-matchmaking-engine.md](./03-matchmaking-engine.md) | Queues, pairing, reconnect, multi-worker, timeouts | ~100-120 | 🔴 CRITICAL |
| 4 | [04-game-resolution.md](./04-game-resolution.md) | Pong, Chess, anti-cheat, prize distribution, VRF | ~80-100 | 🟡 IMPORTANT |
| 5 | [05-ws-protocol.md](./05-ws-protocol.md) | Messages, validation, rate-limit, heartbeat, sessions | ~60-80 | 🟡 IMPORTANT |
| 6 | [06-blockchain-events.md](./06-blockchain-events.md) | Event listener, processors, VRF callbacks, Redis pub/sub | ~40-50 | 🔴 CRITICAL |
| 7 | [07-monitoring-reliability.md](./07-monitoring-reliability.md) | Circuit breaker, retry, health check, shutdown, recovery | ~30-40 | 🟢 NICE-TO-HAVE |
| **Total** | | | **~510-630** | |

## Estado Actual

| Métrica | Valor |
|---------|-------|
| Feature files | 8 (auth: 5, matchmaking: 2, duel-matching: 1) |
| Escenarios en feature files | 130 (todos passing) |
| Step definitions | 20+ archivos en `specs/step-definitions/` |
| Infrastructure tasks | 3/13 (00-infrastructure.md) |
| Unit test files | 1192 |
| CI workflow | ✅ bdd.yml passing |

## Objetivo

Llevar el BDD al mismo nivel de cobertura y calidad que las suites de unit tests existentes (1192 test files) que cubren todos los módulos del proyecto.

## Estructura del Proyecto BDD

```
docs/bdd-roadmap/
├── 00-infrastructure.md    ← Infraestructura base (Cucumber, runner, helpers)
├── 00-overview.md          ← Este archivo (índice global)
├── 01-auth-wallet.md      ← SIWE auth, sessions, deposit, withdraw, balance
├── 02-duel-lifecycle.md   ← Saga creation, state machine, resolution, cancel, inDuel
├── 03-matchmaking-engine.md ← Queues, FIFO pairing, reconnect, multi-worker
├── 04-game-resolution.md  ← Pong, Chess, anti-cheat, prize distribution, VRF
├── 05-ws-protocol.md      ← Messages, validation, rate-limit, heartbeat, sessions
├── 06-blockchain-events.md ← Event listener, processors, VRF callbacks, Redis pub/sub
└── 07-monitoring-reliability.md ← Circuit breaker, retry, health check, shutdown, recovery
```

## Cómo Usar

Cada archivo `XX-naming.md` es un checklist independiente:

- Cada item tiene un check `[ ]` para marcar cuando se implementa
- Los scenarios de ejemplo muestran el formato Gherkin esperable
- Los escenarios están organizados por dominio de negocio
- Cada scenario tiene una etiqueta de prioridad: `@critical`, `@important`, o sin etiqueta

### Flujo de Implementación

1. **Comienza por las fases CRITICAL** (01, 02, 03, 06) — manejan dinero y autenticación
2. **Continúa con las fases IMPORTANT** (04, 05) — flujo de juego y comunicación
3. **Termina con las fases NICE-TO-HAVE** (07) — monitoring y resiliencia

### Formato de Cada Archivo

Cada archivo de roadmap sigue esta estructura:

1. **Resumen** — tabla con total de escenarios y prioridad
2. **Estado Actual** — feature files existentes y unit tests relacionados
3. **Secciones por dominio** — agrupadas por tema de negocio
4. **Ejemplos Gherkin** — bloques de código con `gherkin` language tag
5. **Checklist de escenarios** — `[ ]` para cada escenario por implementar
6. **Resumen final** — tabla con desglose por dominio y prioridad

### Convenciones de Nomenclatura

- **Gherkin keywords**: Feature, Scenario, Given, When, Then, And, But (en inglés)
- **Descripciones**: Español (España, norma RAE)
- **Títulos de Feature**: "Autenticación SIWE", "Creación de duelos", etc.
- **Etiquetas**: `@critical`, `@important`
- **Checkboxes**: `[ ]` (sin marcar) / `[x]` (completado)

### Prioridades

| Emoji | Prioridad | Qué cubre |
|-------|-----------|-----------|
| 🔴 | CRITICAL | Todo lo que maneja dinero, autenticación, seguridad de fondos |
| 🟡 | IMPORTANT | Flujo de juego, comunicación, experiencia del jugador |
| 🟢 | NICE-TO-HAVE | Monitoring, observabilidad, edge cases, optimizaciones |

## Dependencias entre Fases

```
00-infrastructure (base)
    ↓
01-auth-wallet (auth + wallet)
    ↓
03-matchmaking (matchmaking requiere auth)
    ↓
02-duel-lifecycle (duelos requieren matchmaking)
    ↓
06-blockchain-events (duelos generan eventos on-chain)
    ↓
04-game-resolution (eventos on-chain → resolución)
    ↓
05-ws-protocol (comunicación en todas las fases)
    ↓
07-monitoring (monitoring cubre todo el sistema)
```

## Métricas de Progreso

| Fase | Escenarios | Completados | % |
|------|-----------|-------------|---|
| 01-auth-wallet | ~80-100 | 52 | ~55% |
| 02-duel-lifecycle | ~120-150 | 38 | ~28% |
| 03-matchmaking | ~100-120 | 25 | ~22% |
| 04-game-resolution | ~80-100 | 0 | 0% |
| 05-ws-protocol | ~60-80 | 0 | 0% |
| 06-blockchain-events | ~40-50 | 0 | 0% |
| 07-monitoring | ~30-40 | 0 | 0% |
| **Total** | **~510-630** | **115** | **~20%** |