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
 * For Axiom: endpoint `https://api.axiom.co/v1/logs` (or the configured
 * AXIOM_DOMAIN), headers `authorization=Bearer <token>,x-axiom-dataset=<dataset>`.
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
