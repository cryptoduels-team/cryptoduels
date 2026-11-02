# Ship worker logs to Axiom (OTLP)

> **Clase: R (recetario)**

**Scope**: how the worker ships its structured logs to **Axiom Personal** (free)
through OpenTelemetry, so logs survive restarts, scale-out and Railway's short
retention. Decision: ADR-0019 (stdout + aggregator). Logger engine: ADR-0012.

**Verified end-to-end on 2026-10-08** (org edge: EU Central 1, dataset
`cryptoduels-worker`): a `logger.info(...)` emitted from the real
`apps/worker/src/logger.ts` landed in Axiom with `attributes.action`,
`severity_text` and `service.name` — so the code path is proven.

## Why this shape

- The worker already writes **one JSON line per event to stdout** (12-Factor XI).
- We add **one more destination** for the same line: an OTLP exporter inside
  pino (`pino-opentelemetry-transport`). It is **additive and off by default** —
  with no endpoint set, the logger is byte-identical to before and spawns no
  worker thread.
- The transport reads the **standard OpenTelemetry environment variables**, so
  the wiring is vendor-neutral: switching from Axiom to any OTLP backend is a
  variable change, not a code change.

## Axiom setup (one time, ~5 minutes)

1. Create an account at <https://axiom.co> (sign-up, then the Console lives at
   <https://app.axiom.co>). Personal plan: **$0 permanent**, no credit card —
   25 GB storage, **30-day retention**.
2. **Create a dataset** of type **Events** (for logs). Pick a name, e.g.
   `cryptoduels-worker`.
3. **Create an API token** with permission to **ingest** into that dataset.
   Copy it once — Axiom does not show it again.
4. Note your **edge deployment base domain** — Console → **Settings → General**, in
   the *Edge deployment* section. Ingest goes to that domain, **not** `api.axiom.co`
   (which serves Axiom's other API endpoints):
   - US East 1 (AWS): `us-east-1.aws.edge.axiom.co`
   - EU Central 1 (AWS): `eu-central-1.aws.edge.axiom.co`

   The domain is the *base* domain from that list, not something the Console
   prints for you under a separate heading. On an organization whose default edge
   deployment is EU Central 1, the Console's *Endpoints* panel answers that
   endpoints are not available in the default region — it only exists for
   deployments other than the default. Read the value from the list above.

## Railway variables (worker service)

| Variable | Value | Secret? |
|---|---|---|
| `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` | `https://<EDGE_DOMAIN>/v1/logs` (this org: `https://eu-central-1.aws.edge.axiom.co/v1/logs`) | no |
| `OTEL_EXPORTER_OTLP_LOGS_PROTOCOL` | `http/protobuf` (default) | no |
| `OTEL_EXPORTER_OTLP_LOGS_HEADERS` | `authorization=Bearer <API_TOKEN>,x-axiom-dataset=<DATASET>` | **YES — seal it** |
| `OTEL_RESOURCE_ATTRIBUTES` | `service.name=worker,service.version=<git sha>,deployment.environment=production` | no |

**Seal `OTEL_EXPORTER_OTLP_LOGS_HEADERS`**: it contains the ingest token. See
`docs/runbooks/railway-sealed-variables.md`. Setting it unsealed would expose a
write credential to anyone with dashboard read access.

Redeploy after setting them. Startup is unaffected: the endpoint is validated
locally (`isOtlpEndpointMisconfigured`); a malformed URL warns once
(`logger:otlp_endpoint_rejected`) and the logger keeps writing to stdout.

### Current production configuration (2026-10-08, verified end-to-end)

| Variable | Value |
|---|---|
| `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` | `https://eu-central-1.aws.edge.axiom.co/v1/logs` |
| `OTEL_EXPORTER_OTLP_LOGS_HEADERS` | `authorization=Bearer <sealed>,x-axiom-dataset=cryptoduels-worker` — **sealed** in the dashboard; the value never lives in this repo |
| `OTEL_RESOURCE_ATTRIBUTES` | `service.name=worker,service.version=${{RAILWAY_GIT_COMMIT_SHA}},deployment.environment=production` |

Axiom organization edge: **EU Central 1**. Dataset: **`cryptoduels-worker`**
(type Events). `service.version` resolves to the commit of each deployment via
Railway's own `RAILWAY_GIT_COMMIT_SHA`, so every log line is attributable to a
build.

> Railway deploys the **`main`** branch. These variables are inert until a
deployment that CONTAINS the OTLP wiring reaches `main` — setting a variable
does not add code.

## Verify

```bash
# the worker still writes JSON to stdout (Railway viewer)
railway logs --service worker --tail 50 | jq -c 'select(.action=="duel:resolved")'
```

In Axiom, the pino fields land under `attributes.*` (the OTLP data model), so
filter by `attributes.action` — NOT `action`. The top-level OTLP fields are
`_time`, `observed_time`, `severity_text`, `severity_number`, `service.name`.
Verified 2026-10-08 against a real shipped event:

```apl
['cryptoduels-worker']
| where attributes.action == "duel:resolved"
| summarize count() by bin_auto(_time)
```

Errors only: `| where severity_number >= 17` (OTLP severity numbers: info 9,
warn 13, **error 17**, fatal 21).

## Behaviour and limits

- **Fail-open**: if Axiom is unreachable, the OTLP copy is dropped and the
  stdout/file destinations are unaffected. Export errors from the OTel batch
  processor are **not surfaced by default** — a known OTel SDK behaviour. If you
  need them, enable OTel diagnostic logging on the transport
  (`diag.setLogger`); treat it as a follow-up, not a blocker.
- **Redaction applies to both destinations**: pino's `redact` runs at
  serialization and `redactDeep` runs before the logger is called, so the OTLP
  record is redacted exactly like the stdout one.
- **Volume**: 25 GB / 30 days on the free plan. At the current scale a duel
  produces a few KB, so this is far from binding; revisit when log volume grows.
- **Free-plan retention is 30 days.** Longer retention is a paid Axiom Cloud
  feature ($25/mo platform fee + usage).

## Rollback

Delete or empty `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` and redeploy. Shipping stops;
stdout and the optional `WORKER_LOG_FILE` tee keep working. Nothing else in the
logger changes.

## Web (Vercel) — through our own route

Vercel **Drains require a Pro plan** ($20/user/mo); the Hobby plan keeps runtime
logs for 1 hour only. So the browser does not talk to Axiom — it cannot, because
that would put the OTLP token in every visitor's DevTools.

`logEvent(event, fields, level)` (`apps/web/src/shared/lib/log-event.ts`) posts to
`/api/log`, and the route (`apps/web/app/api/log/route.ts`) forwards one OTLP log
record with the credential held server-side.

| Variable | Value | Notes |
|---|---|---|
| `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` | `https://eu-central-1.aws.edge.axiom.co/v1/logs` | **server-only**, never `NEXT_PUBLIC_` |
| `OTEL_EXPORTER_OTLP_LOGS_HEADERS` | `authorization=Bearer <token>,x-axiom-dataset=cryptoduels-web` | **seal it** in Vercel; never in the repo |

**The ingest domain comes from Axiom's docs, not from the Console.** The Console's
*Endpoints* panel only appears for an edge deployment other than the
organization's default, so on this organization (default: EU Central 1) it says
the endpoints are unavailable. The published table is:

| Edge deployment | Base domain for ingest |
|---|---|
| US East 1 (AWS) | `us-east-1.aws.edge.axiom.co` |
| EU Central 1 (AWS) | `eu-central-1.aws.edge.axiom.co` |

`api.axiom.co` is the base domain for every *other* API (query, management), not
for ingest. Pointing ingest there fails and surfaces as a `502` from `/api/log`.

Verify the token, the dataset and the domain together before touching Vercel:

```bash
curl -i -X POST https://eu-central-1.aws.edge.axiom.co/v1/logs   -H 'content-type: application/json'   -H 'authorization: Bearer <TOKEN>'   -H 'x-axiom-dataset: cryptoduels-web'   -d '{"resourceLogs":[{"scopeLogs":[{"logRecords":[{"timeUnixNano":"1","severityNumber":9,"body":{"stringValue":"verify:smoke"}}]}]}]}'
```

`200` means all three are right; `404` means the dataset is not in that edge
deployment.

### The three `401`s, and what each one means

Axiom names the problem, and the names are not interchangeable (verified
2026-11-02 against `eu-central-1`):

| Message | What it means | Fix |
|---|---|---|
| `auth token not provided` | No `authorization` entry reached Axiom | Check the header spec; `/api/log` answers `500` before calling out when the entry is missing, so seeing this means the value arrived empty |
| `token not supported` | **The token does not start with `xaat-`** | It is a Personal Access Token (`xapt-`) or a mangled value. Ingest only accepts **API tokens** |
| `token invalid` | Right shape, no such token | Revoked, deleted, or from another organization |

The prefix is what decides the first two: a made-up `xaat-` value answers
`token invalid`, while `xapt-` and any other string answer `token not
supported`. So `not supported` is a statement about the *kind* of credential,
not about whether it exists.

Create the token from the dataset itself — dataset → **API Tokens** — rather
than from the organization's Personal Access Tokens page.

Without the endpoint the route answers `204` and forwards nothing: local
development and previews need no vendor account.

| Status | Meaning | Who notices |
|---|---|---|
| `204` | forwarded, or nothing to forward | nobody |
| `403` | another origin tried to post | operator, in the Vercel log |
| `413` / `400` | body over 4 KB / not a valid event | operator |
| `429` | over 30 events a minute for that address | operator |
| `500` | endpoint set but `authorization` missing from the header spec | **misconfiguration — fix the variable** |
| `502` | the vendor refused or timed out | operator |

The player never sees any of it: the client fires and forgets. The statuses exist
because dropping every event quietly is how an observability outage hides — a
`500` or `502` in the Vercel log is the only signal that logs are being lost.

**Known limit**: without `WORKER_INTERNAL_URL` and `INTERNAL_RATE_LIMIT_SECRET`
the limiter falls back to in-memory, so each instance allows its own 30/min. On
previews that multiplies by instance count; production uses the distributed one.

Event names are letters, digits and `: _ . -`; field keys are capped at 64
characters and values at 512.

