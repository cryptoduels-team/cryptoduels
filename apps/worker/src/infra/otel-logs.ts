/**
 * OTLP log export configuration for the worker's pino logger.
 *
 * The transport (`pino-opentelemetry-transport`) reads the STANDARD
 * OpenTelemetry environment variables on its own. This module only decides
 * WHETHER export is configured, so:
 *   - with no OTel env set, the logger behaves exactly as before (stdout +
 *     optional file tee, no worker thread);
 *   - the endpoint is validated here (an http/https URL) instead of trusting
 *     the transport to fail silently.
 *
 * Standard variables (OpenTelemetry specification), per-signal first:
 *   OTEL_EXPORTER_OTLP_LOGS_ENDPOINT  >  OTEL_EXPORTER_OTLP_ENDPOINT
 *   OTEL_EXPORTER_OTLP_LOGS_HEADERS   >  OTEL_EXPORTER_OTLP_HEADERS
 *   OTEL_EXPORTER_OTLP_LOGS_PROTOCOL  >  OTEL_EXPORTER_OTLP_PROTOCOL
 *
 * For Axiom: endpoint `https://<edge-domain>/v1/logs`, where `<edge-domain>` is
 * the organization's edge deployment base domain (Console -> Settings ->
 * General), e.g. `us-east-1.aws.edge.axiom.co` or
 * `eu-central-1.aws.edge.axiom.co`. Ingest goes to the EDGE domain;
 * `api.axiom.co` serves the other API endpoints, not log ingest. Headers:
 * `authorization=Bearer <token>,x-axiom-dataset=<dataset>`.
 * See `docs/runbooks/log-shipping-axiom.md`.
 *
 * @module infra/otel-logs
 */

/** Resolved configuration for OTLP log export. */
export interface OtlpLogsConfig {
  /** Validated `http(s)` endpoint the transport will post logs to. */
  readonly endpoint: string;
}

/** The endpoint variable that was set, or undefined when none was. */
function readRawEndpoint(env: Readonly<Record<string, string | undefined>>): string | undefined {
  const raw = env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT ?? env.OTEL_EXPORTER_OTLP_ENDPOINT;
  const trimmed = raw?.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * Whether OTLP log export is configured with a usable endpoint.
 *
 * Returns `undefined` when no endpoint is set (export disabled) OR when the
 * endpoint is set but is not a valid `http(s)` URL — use
 * {@link isOtlpEndpointMisconfigured} to tell those two apart and warn.
 */
export function resolveOtlpLogsConfig(
  env: Readonly<Record<string, string | undefined>>,
): OtlpLogsConfig | undefined {
  const raw = readRawEndpoint(env);
  if (raw === undefined) return undefined;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
  return { endpoint: raw };
}

/**
 * True when an endpoint variable IS set but unusable — the case that deserves a
 * one-time warning, because the operator asked for shipping and is not getting it.
 */
export function isOtlpEndpointMisconfigured(
  env: Readonly<Record<string, string | undefined>>,
): boolean {
  return readRawEndpoint(env) !== undefined && resolveOtlpLogsConfig(env) === undefined;
}

/**
 * Trim the OTLP endpoint variables IN PLACE.
 *
 * The transport reads `process.env` itself, so validating a trimmed value would
 * otherwise disagree with the untrimmed value the transport actually uses.
 * Normalizing the env closes that gap.
 */
export function normalizeOtlpEndpointEnv(env: Record<string, string | undefined>): void {
  for (const key of ['OTEL_EXPORTER_OTLP_LOGS_ENDPOINT', 'OTEL_EXPORTER_OTLP_ENDPOINT']) {
    const value = env[key];
    if (value !== undefined && value !== value.trim()) env[key] = value.trim();
  }
}

/** Minimal shape of a stream that can report asynchronous failures. */
export interface ErrorEmittingStream {
  on(event: 'error', listener: (err: unknown) => void): unknown;
}

/**
 * Build the OTLP transport stream, or `undefined` when it cannot be built.
 *
 * A transport that fails must never take the logger down at boot: the stdout
 * destination keeps working either way. Both the synchronous construction failure
 * and later asynchronous stream errors are routed to `onError`.
 */
export function createOtlpStreamOrUndefined<T extends ErrorEmittingStream>(
  create: () => T,
  onError: (err: unknown) => void,
): T | undefined {
  let stream: T;
  try {
    stream = create();
  } catch (err) {
    onError(err);
    return undefined;
  }
  stream.on('error', onError);
  return stream;
}

/**
 * Rate-limited reporter for a failing OTLP exporter.
 *
 * Not one-shot. An endpoint can refuse the first batch at boot and then fail
 * again days later, and a guard that warns once and never again turns "log
 * shipping is dead" into something nobody sees. This warns on the first failure
 * and then at most once per window, each warning reporting how many failures it
 * swallowed, so an outage stays visible without flooding the logs it cannot ship.
 *
 * `now` is injectable so the window is testable without fake timers.
 */
export function createOtlpFailureReporter(
  warn: (payload: Record<string, unknown>) => void = (payload) =>
    console.warn(JSON.stringify(payload)),
  windowMs = 60_000,
  now: () => number = Date.now,
): (err: unknown) => void {
  let windowStartedAt = 0;
  let suppressed = 0;
  return (err: unknown): void => {
    const current = now();
    if (windowStartedAt !== 0 && current - windowStartedAt < windowMs) {
      suppressed += 1;
      return;
    }
    warn({
      action: 'logger:otlp_transport_error',
      level: 'warn',
      timestamp: new Date(current).toISOString(),
      error: err instanceof Error ? err.message : String(err),
      ...(suppressed > 0 ? { suppressedSinceLastWarning: suppressed } : {}),
    });
    suppressed = 0;
    windowStartedAt = current;
  };
}
