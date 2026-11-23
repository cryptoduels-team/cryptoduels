# Logging — where logs live and how to query them

> **Clase: R (recetario)**

**Scope**: how structured logs are produced, where they go, and the recipes to
read them. The decision behind this is **ADR-0019** (stdout + aggregator, never
log folders in the repo). The logger engine is **pino** (**ADR-0012**).

## The one rule

Every process writes **one JSON line per event** to stdout and lets the platform
capture it (12-Factor XI). The app never manages log files in production.

Shape — identical for the worker and the deploy scripts:

```json
{"action":"duel:resolved","level":30,"time":"2026-10-08T12:00:00.000Z","duelId":"12","winner":"0xabc"}
```

`action` is a stable, greppable identifier. Required fields for fund-moving
operations (`rules/security-logging.md`): `action`, `playerId`, `amount`, `txHash`,
`timestamp`.

## Where logs go

| Process | Destination | Retention |
|---|---|---|
| worker (Railway) | stdout → Railway log viewer + **Axiom (OTLP)** | Railway: corto · Axiom: **30 días** |
| web (Vercel) | stdout → Vercel Runtime Logs | **1 hour** |
| deploy scripts (`contracts`) | the operator's terminal (single-line JSON) | none |

## Local development

```bash
# JSON straight to the terminal
pnpm --filter worker dev

# Human-readable (colors, relative time)
pnpm --filter worker dev:pretty

# More detail
WORKER_LOG_LEVEL=debug pnpm --filter worker dev
```

### Local file tee (development only)

`WORKER_LOG_FILE` appends every line to a file as well as stdout. Keep it under
`.tmp/` (git-ignored); the path must be inside the repo cwd or `os.tmpdir()`:

```bash
# one file per day and hour, locally
WORKER_LOG_FILE=".tmp/logs/$(date +%F)/worker-$(date +%H).log" pnpm --filter worker dev

# read one back, pretty
pnpm --filter worker exec pino-pretty < ".tmp/logs/2026-10-08/worker-12.log"
```

This is a **developer convenience**, not a production mechanism: on Railway the
container is ephemeral and the worker scales to several instances, so a file
would vanish and could never be "the" log. See ADR-0019.

## Production — worker (Railway)

```bash
railway logs --service worker                 # live stream
railway logs --service worker --tail 1000     # last 1000 lines
```

Railway parses the JSON automatically (`level` → severity) and its dashboard
filters support `@action:duel:resolved` and numeric ranges. Locally, filter with
`jq` (structure-aware, unlike `grep`):

```bash
# every resolution of one duel
railway logs --service worker --tail 5000 | jq -c 'select(.duelId=="12")'

# every error
railway logs --service worker --tail 5000 | jq -c 'select(.level>=50)'

# count one action
railway logs --service worker --tail 5000 | jq -r 'select(.action=="bot:match_found") | .action' | wc -l
```

`jq` is preferred over `grep` because a JSON line can contain the substring you
grep for inside a string field; `jq` matches the **field**.

## Production — web (Vercel)

Dashboard → Project → **Logs** (Runtime), or `vercel logs`. Retention is 1 hour;
anything older needs a drain.

## Getting history and alerts (estado)

- **Worker → Axiom: RESUELTO (2026-10-08).** El envío OTLP del worker está en
  producción y documentado en `log-shipping-axiom.md` — retención 30 días,
  queries por `attributes.action`. Para historial del worker usar Axiom, no
  `railway logs` (la retención de Railway es corta).
- **Web (Vercel): ABIERTO.** Hobby guarda solo 1 hora; los drains de Vercel
  requieren plan Pro. Si un incidente toca web, capturar logs ya — ver
  opciones en `log-shipping-axiom.md` §"Web (Vercel)".

Opciones restantes para el lado web (mismas de antes): Vector/Fluent Bit
sidecar, Vercel Log Drain (Pro), o emitir OTLP desde el server de la web.
Decisión pendiente del dueño del proyecto.

## Security rules

- **Never log secrets.** Pino redacts exact paths (`privateKey`, `signature`,
  `token`, `siweNonce`, …) and `redactDeep` masks compound key names
  (`playerSignature`, …). When adding a field that could carry a secret, add it
  to the redaction config **and** a test.
- Logs go to stdout; **nothing is written under version control**. Local files
  live under the git-ignored `.tmp/`.
- Single-line JSON only: a multi-line stack trace breaks line-oriented
  parsing; keep the error message in a field (`error`), not as raw text.

## Testing the logger

```bash
pnpm --filter worker exec vitest run src/logger.test.ts src/logger-env.test.ts
(cd contracts && node --import tsx --test test/deploy-log.test.ts)
```
