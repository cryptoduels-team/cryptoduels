# Ship worker logs to Axiom (OTLP)

**Scope**: how the worker ships its structured logs to **Axiom Personal** (free)
through OpenTelemetry, so logs survive restarts, scale-out and Railway's short
retention. Decision: ADR-0019 (stdout + aggregator). Logger engine: ADR-0012.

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

## Railway variables (worker service)

| Variable | Value | Secret? |
|---|---|---|
| `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` | `https://<EDGE_DOMAIN>/v1/logs` (e.g. `https://us-east-1.aws.edge.axiom.co/v1/logs`) | no |
| `OTEL_EXPORTER_OTLP_LOGS_PROTOCOL` | `http/protobuf` (default) | no |
| `OTEL_EXPORTER_OTLP_LOGS_HEADERS` | `authorization=Bearer <API_TOKEN>,x-axiom-dataset=<DATASET>` | **YES — seal it** |
| `OTEL_RESOURCE_ATTRIBUTES` | `service.name=worker,service.version=<git sha>,deployment.environment=production` | no |

**Seal `OTEL_EXPORTER_OTLP_LOGS_HEADERS`**: it contains the ingest token. See
`docs/runbooks/railway-sealed-variables.md`. Setting it unsealed would expose a
write credential to anyone with dashboard read access.

Redeploy after setting them. Startup is unaffected: the endpoint is validated
locally (`isOtlpEndpointMisconfigured`); a malformed URL warns once
(`logger:otlp_endpoint_rejected`) and the logger keeps writing to stdout.

## Verify

```bash
# the worker still writes JSON to stdout (Railway viewer)
railway logs --service worker --tail 50 | jq -c 'select(.action=="duel:resolved")'
```

In Axiom, open the dataset and filter by `action`. Example APL:

```apl
['cryptoduels-worker']
| where action == "duel:resolved"
| summarize count() by bin_auto(_time)
```

Errors only: `| where level >= 50` (pino levels: 30 info, 40 warn, **50 error**,
60 fatal — the same numeric scale the deploy scripts emit).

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

## Web (Vercel) — not covered here

Vercel **Drains require a Pro plan** ($20/user/mo); the Hobby plan keeps runtime
logs for 1 hour only. To ship web logs without Pro, the web app would emit OTLP
directly from a server context — a separate change with its own decision.
