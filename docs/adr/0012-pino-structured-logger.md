# Adopt pino as the worker structured logger

Adopt pino@^10.3.1 as the structured JSON logger engine under `apps/worker/src/logger.ts`, replacing the hand-rolled `console.error/warn/log` implementation.

## Context

The worker logger (`apps/worker/src/logger.ts`) is a custom implementation that formats JSON and writes to stdout via `console.error` / `console.warn` / `console.info`, with a file tee via `appendFileSync`. It supports four levels (`debug`, `info`, `warn`, `error`), a custom `redactDeep` function for OWASP-sensitive field masking, `AsyncLocalStorage`-based WS connection context (W1.4), and a `WideEvent` builder class.

The custom implementation works but has maintenance and performance costs:

- `redactDeep` must be maintained and tested independently (W1.3 review flagged edge cases at depth cap and cycle guard).
- No built-in child-loggers for per-connection context (W1.4 `WideEvent` works but has no automatic connection-level child).
- Benchmarks from the logging-best-practices skill show pino at ~222k ops/s vs Winston ~36k ops/s (2026 data).
- Adding transports (file rotation, remote sink, OTel export) would require rewriting the tee layer.

## Decision

We will use pino@^10.3.1 as the logger engine under `apps/worker/src/logger.ts`. The public API (`logger.info/warn/error/debug`, `WideEvent` class, `redactDeep` export, and `WideEventFields` type) is preserved so zero call-site changes are required.

Pino is configured with:

- `level` from `WORKER_LOG_LEVEL` env (defaults to `info`).
- `base` object with `service`, `version` (GIT_SHA), and `environment`.
- `redact` paths covering OWASP-sensitive fields: `*.privateKey`, `*.signature`, `*.password`, `*.rawMessage`, `authorization`, `siweNonce`.
- Redaction via pino's native `fast-redact` (no-mutation guarantee, same as the custom `redactDeep`).

Pino's `redact` option handles exact-path redaction at the pino serialization layer.
The custom `redactDeep` export is KEPT as the mandatory boundary layer for compound key
names and nested structures: pino v10 slow-redact bare keys match only top-level paths
(review finding R1-pino-redact-depth), so nested sensitive keys rely on redactDeep's
substring suffix matching. The two layers use the same censor and overlap idempotently.

## Consequences

- **Positiva**: ~6x faster JSON serialization than Winston. Built-in child loggers enable per-WS-connection context without manual wrapping. No postinstall scripts (clean supply chain). Native TypeScript types included.
- **Negativa**: Pino v10.x dropped Node.js 18 support (we target Node 22, so this is acceptable). One new dependency with 12 transitive deps — all under pinojs org or well-known packages. The custom `redactDeep` function (tested in `logger.test.ts`) is replaced by pino's `redact` config.
- **Compensación**: We trade one new dependency and a transitive tree for performance, reduced maintenance surface, and native child-logger support. The redaction strategy is simplified to pino's built-in `fast-redact` rather than maintaining a custom walk function.

## Alternatives considered

- **Winston**: Heavier (~222k ops/s vs ~36k ops/s per logging-best-practices skill), more configuration surface, no built-in child-loggers with the same ergonomics. Rejected — overkill for our 4-level model.
- **consola**: Nuxt-oriented, focused on CLI dev UX (pretty formatting), less suited for structured production JSON logging in a worker. Rejected — wrong primary use case.
- **Keep current hand-rolled logger**: No new dependency, but `redactDeep` is a maintenance burden with known edge cases (depth cap, cycle guard) flagged in W1.3 review. Rejected — pino's `fast-redact` is battle-tested and faster.

---

Dependency evaluation data: license = MIT, last release = 10.3.1 (2026-02-09, 234 days old), GitHub: 18 234 ⭐, 1003 forks, 167 open issues, 0 postinstall/preinstall scripts, 12 direct deps (all pinojs org or well-known: sonic-boom, thread-stream, safe-stable-stringify, pino-std-serializers). No supply-chain concerns.