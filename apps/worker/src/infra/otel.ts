/**
 * OpenTelemetry traces + metrics bootstrap for the worker.
 *
 * Why this exists: `infra/otel-logs.ts` ships logs only, so "did p95 drop?" had
 * no answer — no spans, no histograms. This module starts the SDK that produces
 * them. It is ADDITIVE and OFF BY DEFAULT, exactly like log shipping:
 *
 *   - with no traces or metrics endpoint configured, nothing starts, nothing is
 *     imported eagerly beyond this module, and the worker is byte-identical;
 *   - a configured but unusable endpoint warns once and leaves the worker running
 *     (fail-open on observability, never on funds);
 *   - exporters read the STANDARD OpenTelemetry variables themselves, so the
 *     backend is a variable change, not a code change.
 *
 * Standard variables (OpenTelemetry specification), per-signal first:
 *   OTEL_EXPORTER_OTLP_TRACES_ENDPOINT   >  OTEL_EXPORTER_OTLP_ENDPOINT
 *   OTEL_EXPORTER_OTLP_TRACES_HEADERS    >  OTEL_EXPORTER_OTLP_HEADERS
 *   OTEL_EXPORTER_OTLP_METRICS_ENDPOINT  >  OTEL_EXPORTER_OTLP_ENDPOINT
 *   OTEL_EXPORTER_OTLP_METRICS_HEADERS   >  OTEL_EXPORTER_OTLP_HEADERS
 *
 * For Axiom (verified against https://axiom.co/docs/send-data/opentelemetry on
 * 2026-11-11: logs supported, traces supported, metrics supported), each signal
 * needs its OWN dataset:
 *   traces   https://<edge-domain>/v1/traces    x-axiom-dataset=<traces dataset>
 *   metrics  https://<edge-domain>/v1/metrics   x-axiom-metrics-dataset=<metrics dataset>
 * Note the metrics header is `x-axiom-metrics-dataset`, NOT `x-axiom-dataset`.
 * See `docs/runbooks/performance-measurement.md`.
 *
 * @module infra/otel
 */

import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';

/** Export interval. One export a minute keeps Axiom ingest flat under load. */
export const METRIC_EXPORT_INTERVAL_MS = 60_000;

/** Validated telemetry configuration. At least one signal is always present. */
export interface TelemetryConfig {
  readonly tracesEndpoint?: string;
  readonly metricsEndpoint?: string;
}

type Env = Readonly<Record<string, string | undefined>>;

function readUrl(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (trimmed === undefined || trimmed === '') return undefined;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return trimmed;
  } catch {
    return undefined;
  }
}

function readTracesRaw(env: Env): string | undefined {
  return env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ?? env.OTEL_EXPORTER_OTLP_ENDPOINT;
}

function readMetricsRaw(env: Env): string | undefined {
  return env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT ?? env.OTEL_EXPORTER_OTLP_ENDPOINT;
}

/**
 * Resolve what to start, or `undefined` when nothing is configured.
 *
 * A signal whose endpoint is absent is simply not exported; a signal whose
 * endpoint is set but unusable is dropped here and reported by
 * {@link describeMisconfiguration}.
 */
export function resolveTelemetryConfig(env: Env): TelemetryConfig | undefined {
  const tracesEndpoint = readUrl(readTracesRaw(env));
  const metricsEndpoint = readUrl(readMetricsRaw(env));
  if (tracesEndpoint === undefined && metricsEndpoint === undefined) return undefined;
  return {
    ...(tracesEndpoint === undefined ? {} : { tracesEndpoint }),
    ...(metricsEndpoint === undefined ? {} : { metricsEndpoint }),
  };
}

/**
 * Human-readable list of signal variables that were set but unusable.
 *
 * Empty when nothing is set (export disabled by choice) or when everything is
 * valid. Non-empty means the operator asked for a signal and is not getting it.
 */
export function describeMisconfiguration(env: Env): readonly string[] {
  const broken: string[] = [];
  // Name the variable the operator ACTUALLY set: blaming the signal-specific
  // variable when only the shared fallback is broken sends them to the wrong row.
  if (
    readUrl(env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT) === undefined &&
    isSet(env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT)
  ) {
    broken.push('OTEL_EXPORTER_OTLP_TRACES_ENDPOINT');
  } else if (isSet(readTracesRaw(env)) && readUrl(readTracesRaw(env)) === undefined) {
    broken.push('OTEL_EXPORTER_OTLP_ENDPOINT');
  }
  if (
    readUrl(env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT) === undefined &&
    isSet(env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT)
  ) {
    broken.push('OTEL_EXPORTER_OTLP_METRICS_ENDPOINT');
  } else if (isSet(readMetricsRaw(env)) && readUrl(readMetricsRaw(env)) === undefined) {
    broken.push('OTEL_EXPORTER_OTLP_ENDPOINT');
  }
  return [...new Set(broken)];
}

/**
 * Present at all, including as an empty string.
 *
 * An empty value is a misconfiguration worth reporting, not an absence: whoever
 * set the variable wanted the signal and is not getting it. Hence `undefined`
 * is the only value that counts as unset.
 */
function isSet(raw: string | undefined): boolean {
  return raw !== undefined;
}

/** Handle to the running SDK, or a no-op when telemetry is off. */
export interface TelemetryHandle {
  readonly enabled: boolean;
  shutdown(): Promise<void>;
}

/**
 * The handle of the SDK this process started, if any.
 *
 * The preload cannot hand its export to the worker: `--import` evaluates it
 * before the module graph exists, so nothing in the app imports it. A module
 * level registry is the only way the graceful shutdown sequence can reach the
 * SDK and flush it.
 */
let running: TelemetryHandle | undefined;

/**
 * Budget for the flush at shutdown.
 *
 * The drain watchdog force-exits at drainingSeconds - 2, so a flush that hangs
 * on an unreachable collector would turn a clean redeploy into exit(1). The
 * flush runs last and everything else has already closed, so abandoning it
 * costs the last interval, not the shutdown.
 */
export const TELEMETRY_SHUTDOWN_TIMEOUT_MS = 5_000;

/**
 * Flush and stop the running SDK. Safe to call when telemetry is off or when it
 * was already stopped.
 *
 * Without this the batched spans and the metric reader's last interval are
 * dropped on every SIGTERM, which is exactly the window an operator wants to
 * inspect after a bad deploy.
 */
export async function shutdownTelemetry(
  timeoutMs: number = TELEMETRY_SHUTDOWN_TIMEOUT_MS,
): Promise<void> {
  const handle = running;
  running = undefined;
  if (handle === undefined) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      handle.shutdown(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } catch (err) {
    // A failed flush must never decide the exit code of a process that is
    // settling funds: report it and let the drain finish cleanly.
    defaultLog({
      action: 'otel:shutdown_failed',
      level: 'warn',
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

const DISABLED: TelemetryHandle = { enabled: false, shutdown: async () => {} };

export type TelemetryLog = (payload: Record<string, unknown>) => void;

const defaultLog: TelemetryLog = (payload) => console.warn(JSON.stringify(payload));

/**
 * Start the SDK for the configured signals.
 *
 * Never throws: a failed start is reported through `log` and returns a disabled
 * handle. Observability must not be able to stop a worker that settles funds.
 */
export function startTelemetry(
  config: TelemetryConfig | undefined,
  log: TelemetryLog = defaultLog,
): TelemetryHandle {
  if (config === undefined) return DISABLED;

  try {
    const traceExporter =
      config.tracesEndpoint === undefined
        ? undefined
        : new OTLPTraceExporter({ url: config.tracesEndpoint });

    const metricReader =
      config.metricsEndpoint === undefined
        ? undefined
        : new PeriodicExportingMetricReader({
            exporter: new OTLPMetricExporter({ url: config.metricsEndpoint }),
            exportIntervalMillis: METRIC_EXPORT_INTERVAL_MS,
          });

    const sdk = new NodeSDK({
      ...(traceExporter === undefined ? {} : { traceExporter }),
      ...(metricReader === undefined ? {} : { metricReader }),
      // Chosen, not "auto everything": HTTP gives server-side spans without
      // touching the module graph beyond what the SDK already patches. Each extra
      // instrumentation is an experimental patch on a production process.
      //
      // UndiciInstrumentation is deliberately absent: every version of it pairs
      // with the core 3.x line, and this repo's hoisted node_modules allows ONE
      // @opentelemetry/core, which pino's log transport pins to 2.x. Adding it
      // would break log shipping to Axiom. RPC latency is measured by op.duration
      // around the operations that call the chain, and end to end by k6.
      instrumentations: [new HttpInstrumentation()],
    });

    sdk.start();
    log({ action: 'otel:started', level: 'info', signals: describeSignals(config) });

    let stopped = false;
    const handle: TelemetryHandle = {
      enabled: true,
      async shutdown(): Promise<void> {
        if (stopped) return;
        stopped = true;
        await sdk.shutdown();
      },
    };
    running = handle;
    return handle;
  } catch (err) {
    log({
      action: 'otel:start_failed',
      level: 'warn',
      error: err instanceof Error ? err.message : String(err),
    });
    return DISABLED;
  }
}

function describeSignals(config: TelemetryConfig): readonly string[] {
  const signals: string[] = [];
  if (config.tracesEndpoint !== undefined) signals.push('traces');
  if (config.metricsEndpoint !== undefined) signals.push('metrics');
  return signals;
}
