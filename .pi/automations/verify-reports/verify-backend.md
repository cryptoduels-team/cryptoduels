# Verify-skills — Grupo backend (2026-11-10)

Run de `update-skills --deep --group backend` (PR #1649). Verificación read-only
del contenido de las 13 skills del grupo contra el código real del monorepo,
repartida en 3 sub-agentes (5/4/4 skills). Ninguna skill ni código fue editado
por los verificadores.

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| concurrency-patterns | 11 | 0 | 2 | 0 | 0 | 84% | Parcial |
| dependency-injection-node | 5 | 0 | 2 | 0 | 0 | 71% | Parcial |
| duel-state-recovery | 12 | 0 | 3 | 0 | 0 | 80% | Parcial |
| event-driven-architecture | 9 | 0 | 1 | 0 | 0 | 90% | Parcial |
| latency-critical-systems | — | — | — | — | — | — | SKIP (sin `rules.yaml`) |
| matchmaking-engine | 12 | 0 | 3 | 0 | 0 | 80% | Parcial |
| message-protocol-design | 14 | 0 | 1 | 0 | 0 | 93% | Completo |
| on-chain-event-listener | 10 | 0 | 2 | 0 | 0 | 83% | Parcial |
| operator-wallet-management | 20 | 0 | 1 | 0 | 0 | 95% | Completo |
| redis-patterns | 11 | 1 | 0 | 0 | 0 | 92% | Violation |
| resilience-patterns | 12 | 2 | 1 | 0 | 0 | 80% | Violation |
| saga-orchestration | 8 | 3 | 0 | 0 | 0 | 73% | Violation |
| ws-protocol | 15 | 0 | 0 | 0 | 0 | 100% | Completo |

**Totales**: ~139 OK, 6 VIOLATION, 16 NOT_IMPL, 1 skill sin `rules.yaml`.
Los 6 VIOLATION son hallazgos de triage sobre `apps/worker` y **no se corrigen en
este PR**: son deuda preexistente, fuera del alcance de un refresh de skills.

## VIOLATION (triage pendiente)

- [ ] `redis-patterns/no-keys-command` — `redis.keys(` en
  `apps/worker/src/matchmaking/bot-recovery-redis-keys.ts:149` y en dos `.wire.test.ts`
  (`redis-queue.wire.test.ts:226`, `requeue-pair.wire.test.ts:72`). Las dos últimas están
  fuera del target de la regla (tests); el uso en `bot-recovery-redis-keys.ts` sí cuenta.
- [ ] `resilience-patterns/retry-backoff-jitter` — `apps/worker/src/infra/effect-retry.ts:71`
  y `apps/worker/src/infra/backoff.ts:25` usan jitter uniforme 0.5x–1.5x, no jitter
  decorrelacionado (`min(max, rand(min, 3 * prevDelay))`). Riesgo: thundering herd.
- [ ] `resilience-patterns/process-once-not-on` — `apps/worker/src/keeper-main.ts:140`
  registra `process.on('SIGTERM')`; `bootstrap.ts:360` ya usa `process.once`. Un segundo
  SIGTERM dispararía el handler dos veces.
- [ ] `saga-orchestration/compensation-reverse-order` —
  `apps/worker/src/ws/saga/create-duel-compensate.ts:168-295`: la compensación ejecuta los
  pasos en orden forward (clearDuel p1→p2→requeue p1→p2→notify), no en orden inverso.
  Confirmar si el orden es intencional (clearDuel/requeue son idempotentes) o es defecto.
- [ ] `saga-orchestration/compensation-idempotent` — `checkReceiptBeforeCompensate` existe
  (`create-duel-compensate.ts:103`) pero solo se usa como guard global al inicio, no en cada
  paso de compensación.
- [ ] Triage conjunto: 4 de los 6 hallazgos viven en `apps/worker/src/ws/saga` y
  `apps/worker/src/infra`; decidir si se abren issues separados por área.

## NOT_IMPL (16)

Reglas que la skill documenta y el código no implementa, o implementa en otro sitio
que el target de la regla. Verificados contra el árbol real; los falsos positivos
detectados se anotan como tales.

- [ ] `concurrency-patterns/fencing-token-funds` — **falso positivo / Drift del rules.yaml**:
  la skill dice "NO-GO", pero la implementación existe
  (`apps/worker/src/concurrency/fencing-token.ts:3`,
  `ws/saga/create-duel-saga-steps.ts:61`, `concurrency/fencing-token.wire.test.ts:35`).
  Actualizar la nota del `rules.yaml` a GO.
- [ ] `concurrency-patterns/ioredis-mock-deprecated` — el patrón testcontainers aparece una
  sola vez (`matchmaking/matchmaking-multi-worker.property.wire.test.ts:24`); el resto de
  tests usan `vi.mock`/Redis falso. La regla describe una convención no adoptada.
- [ ] `dependency-injection-node/deps-object-3-plus` — el objeto `Deps` solo se aplica en
  `apps/worker/src/ws/**`; fuera de ahí siguen los argumentos posicionales.
- [ ] `dependency-injection-node/interfaces-minimal` — mismo estado que la anterior (misma
  condición, regla duplicada en el `rules.yaml`).
- [ ] `duel-state-recovery/vrf-recovery-readcontract` — no hay `readContract` en la ruta real
  de recovery de VRF; solo en mocks y helpers de test.
- [ ] `duel-state-recovery/recovery-timeout` — no existe el hard timeout de `120_000` ms en
  la recuperación; los `120_000` encontrados son del duel reaper.
- [ ] `duel-state-recovery/retry-rpc-failures` — no hay envoltorio `withRetry` aplicado al RPC
  de recovery; el retry va por Effect (`infra/effect-retry.ts`).
- [ ] `event-driven-architecture/command-query-separation` — existe `events/commands/`, pero
  no un directorio de queries; la separación está a medias.
- [ ] `matchmaking-engine/ioredis-command-timeout` — `commandTimeout: 3_000` está en
  `apps/worker/src/infra/redis.ts:37`, no en `package.json` como busca la regla.
- [ ] `matchmaking-engine/notify-after-redis-write` — la notificación no sale de la capa
  matchmaking sino de `ws/commands/propose-commit.ts`; el prefijo buscado (`player:`) no
  aparece (la key real es `mm:player:`).
- [ ] `message-protocol-design/serialize-once-broadcast` — no existe serialización única para
  broadcast; `JSON.stringify` aparece en `ws/handlers.ts` solo para timeouts.
- [ ] `on-chain-event-listener/secure-block-tag` — se usa `blockTag: 'safe'` solo para
  monitorizar lag (`events/listener-recovery-strategy.ts:43`); la confirmación de eventos de
  fondos usa `latest - margin`. La nota del `rules.yaml` ya documenta la decisión.
- [ ] `on-chain-event-listener/deploy-block-fallback` — el bloque de deploy viene de config
  (`events/listener.ts:209`), no de una constante `DEPLOY_BLOCK`.
- [ ] `operator-wallet-management/key-rotation-on-chain-first` — el Vault no expone
  `setOperator`; la rotación on-chain no es posible con el contrato actual.
- [ ] `resilience-patterns/rpc-fallback-transport` — no hay `fallback: [...]` en el
  `publicClient` de viem; solo menciones en comentarios y tests.
- [ ] `latency-critical-systems` — la skill no tiene `references/rules.yaml`, así que no es
  verificable (misma causa que el warning de cobertura de `validate:skills`).

## Drift de documentación detectado

- [ ] `concurrency-patterns/references/rules.yaml :: fencing-token-funds` declara "NO-GO"
  mientras el código ya implementa fencing tokens. Es el único drift de contenido del grupo.

## Cómo reproducir

```bash
pnpm run validate:skills
node scripts/skills/check-rules.mjs --baseline-from-ref origin/main
```

`validate:skills` queda en `OK — skills layer is consistent.` con 4 warnings
`target-empty-not-implemented` (artefactos que realmente no existen: Foundry
`expectDelegateCall`, think-time de k6, Medusa, `.railwayignore`) y 1 warning de
cobertura (`latency-critical-systems`, `agent-harness-construction`).
