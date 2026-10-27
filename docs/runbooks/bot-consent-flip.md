# Runbook — Flip `BOT_CONSENT_ENABLED=true` en producción

> **Clase: R (recetario)**
>
> **Constitución**: `docs/constitutions/MATCHMAKING-CONSTITUTION.md` §1.8 (Property #8).
> **Chain implementing**: PR #407 (foundation) · #408 (worker) · #409 (frontend) · #410 (hardening).

Property #8 prohíbe emparejar a un humano contra un bot sin consentimiento explícito. La chain ya está mergeada en `main` y dormita detrás del flag `BOT_CONSENT_ENABLED=false` (default prod). Este runbook describe cómo flipear a `true` y validar.

---

## Pre-flip (mandatorio — todo verde antes de proceder)

### 1. Confirmar que PR-D está en producción

```bash
# Local
git log --oneline -1 main
# Esperado: d379fb6 fix(worker): bot consent hardening — balance re-check + race re-join resolution (#410)
```

Comparar contra el SHA actualmente desplegado en Railway:

```bash
railway login              # refrescar token si caducó
railway link               # apuntar al proyecto cryptoduels
railway status             # confirma proyecto + environment activo
railway logs --tail 5      # buscar "build started" reciente; SHA debe coincidir
```

Si el SHA en Railway ≠ `d379fb6` → **NO flipear**. Forzar redeploy primero:
```bash
railway up               # o triggerear desde dashboard
```

### 2. Baseline de métricas con flag OFF

Con flag OFF, los siguientes contadores deben ser **cero** en las últimas 24h:

| Log clave | Esperado pre-flip |
|-----------|-------------------|
| `bot_consent:offered` | 0 |
| `bot_consent:accepted` | 0 |
| `bot_consent:declined` (reason: `declined` \| `silence_timeout` \| `accept_failed_balance`) | 0 |
| `bot:match_found action=bot_match` | > 0 (legacy path activo) |

Comando:
```bash
railway logs --tail 1000 | grep -E "bot_consent|bot:match_found" | sort | uniq -c
```

Si hay `bot_consent:*` no-cero con flag OFF → **bug grave**. Investigar antes de flipear.

### 3. Tests verdes en la rama desplegada

```bash
cd <repo-root>
pnpm --filter worker test     # 1114/1114
pnpm --filter shared test     # 62/62
pnpm --filter web test        # 1554/1554
```

Si algún paquete falla → no flipear, debuggear primero.

### 4. Confirmar variable existe en Railway

```bash
railway variables --service worker | grep BOT_CONSENT
```

Si no existe → añadirla con valor `false` primero (deploy no-op), luego flipear a `true`:
```bash
railway variables set BOT_CONSENT_ENABLED=false --service worker
# Verificar que el deploy resultante mantiene legacy path antes de continuar
```

---

## The flip

### Comando (Railway CLI)

```bash
railway variables set BOT_CONSENT_ENABLED=true --service worker
```

Railway redeploya automáticamente. Observar:

```bash
railway logs --tail --service worker
```

Esperar a:
- `Server listening on port {PORT}` — proceso arriba
- `[GET] /healthz 200` — readiness OK

### Comando alternativo (dashboard)

1. `https://railway.app/project/{PROJECT_ID}/service/{WORKER_ID}/variables`
2. Editar `BOT_CONSENT_ENABLED` → `true`
3. Save (dispara redeploy automático)

### Variables relacionadas (verificar valores)

| Variable | Valor recomendado prod |
|----------|------------------------|
| `BOT_CONSENT_ENABLED` | `true` (lo que flipeamos) |
| `BOT_CONSENT_TIMEOUT_MS` | `10000` (default — 10s ventana de oferta) |
| `BOT_ENABLED` | `true` (sin esto el flag de consent no hace nada) |
| `BOT_PRIVATE_KEY` | configurada |
| `BOT_ADDRESS` | configurada |
| `BOT_MATCH_DELAY_MS` | `5000` (default — 5s antes de ofrecer) |

---

## Post-flip validation (T+1h → T+24h)

### T+5min — Smoke test

Conectar dos navegadores con wallets distintas a producción:

1. **Wallet A**: join queue tier 1 coin-flip
2. **Wallet B**: NO join (queremos que A espere)
3. **Wallet A** debe recibir tras ~5s (`BOT_MATCH_DELAY_MS`):
   - Mensaje WS `queue:bot_offered` con `{ tier: 1, gameType: 0, timeoutMs: 10000 }`
   - UI muestra `BotOfferState`: card "Sin oponente humano disponible. ¿Quieres aceptar un duelo contra un oponente bot?"
4. **Wallet A** click "Aceptar oponente bot" → se crea duelo, navega a `/duel`

Si esto no pasa: **rollback inmediato** (ver más abajo).

### T+1h — Logs check

```bash
railway logs --tail 5000 | grep "bot_consent" | sort | uniq -c
```

Esperado: contadores positivos y proporcionados:
- `bot_consent:offered` >= número de queues que timeout-ean sin match humano
- `bot_consent:accepted` + `bot_consent:declined` ≈ `bot_consent:offered`
- `bot_consent:declined reason=accept_failed_balance` debe ser **muy raro** (jugador retira durante la ventana)

### T+24h — KPIs

| KPI | Banda OK | Acción si fuera |
|-----|----------|-----------------|
| Accept rate | 60-95% | < 50% → revisar UX copy / countdown duration |
| Silence timeout rate | < 20% | > 30% → countdown muy corto, considerar 15s |
| Balance fail rate | < 1% | > 5% → posible race grave, investigar |
| Bot duels created | similar al pre-flip | Caída > 20% → flujo bloqueando duelos |
| Error rate worker | == baseline | Pico → revisar error tracking / logs del worker |

### T+7 días — Decisión continuar / rollback

Si KPIs en banda y zero ASK-CRITICAL/HIGH en error tracking → **chain estable**. Schedule remove legacy en T+30 días.

Si KPIs degradados → ver sección Rollback.

---

## Rollback

### Trigger inmediato

Cualquiera de:
- Smoke test T+5min falla
- Spike de errores 5xx en `/healthz` worker
- Error tracking ASK-CRITICAL: fund-loss, auth bypass, mutex deadlock
- Players reportan "queue stuck" en una proporción > 1%

### Comando

```bash
railway variables set BOT_CONSENT_ENABLED=false --service worker
```

Redeploy automático. **Tiempo a rollback estimado**: 1-2 min.

Tras rollback:
1. Confirmar legacy path activo (`bot:match_found action=bot_match` vuelve a aparecer)
2. Confirmar `bot_consent:offered` se detiene
3. Post-mortem en Engram: `incident/bot-consent-flip-{fecha}`

### Rollback de código (extremo)

Solo si el flag-flip no estabiliza:
```bash
git revert d379fb6  # PR-D
git revert 74d4282  # PR-C (frontend)
git revert 0cedbd0  # PR-B (worker module)
# Mantener 2b629aa (PR-A) — solo añade export sin cambiar runtime
```

---

## Remove legacy (T+30 días con flag ON estable)

Tras dos releases estables con `BOT_CONSENT_ENABLED=true`:

1. Eliminar la rama `else { void executeBotMatch(...) }` en `apps/worker/src/matchmaking/bot.ts` dentro de `scheduleBotMatch`. La oferta de consent pasa a ser el único path.
2. Eliminar `BOT_CONSENT_ENABLED` del config (default behavior).
3. Actualizar `docs/constitutions/MATCHMAKING-CONSTITUTION.md` removiendo cualquier nota sobre legacy path.
4. PR con label `chore: remove legacy bot auto-inject path`.

---

## Notas

- **NEVER-PAUSE invariant**: `withdraw` y `cancelDuel` siguen disponibles durante la ventana de oferta (validado por test CW.T14 en `bot-consent-wiring.test.ts`).
- **Race re-join**: si el jugador se re-encola en otro bucket entre offer y accept, el consent gana — el accept lo lleva al bucket originalmente ofertado (test CW.T23).
- **Balance race**: si retira fondos en la ventana de 10s, accept short-circuits con `INSUFFICIENT_BALANCE` (test CW.T15).
- **Idempotencia**: doble-click en "Aceptar" no envía dos `queue:bot_accepted` (hook `useBotOfferHandler` submitted-ref guard).

## Referencias

- `docs/constitutions/MATCHMAKING-CONSTITUTION.md` §1.8 — Property #8
- `apps/worker/src/matchmaking/bot-consent.ts` — state machine
- `apps/worker/src/matchmaking/bot-consent-wiring.ts` — balance check + race resolution
- `apps/web/src/matchmaking/ui/BotOfferState.tsx` — UI inline card
- Engram observations: `sdd/bot-consent-flow/{explore,proposal,spec,design,tasks,decisions,apply-progress,hardening}`
- Última prueba: — (sin tabletop registrado; la ejecución real del flip
  cuenta como prueba — verificación de documento 2026-08-04).
