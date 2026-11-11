/**
 * Telemetry preload — must run BEFORE the worker, not inside it.
 *
 *   node --import ./dist/otel-bootstrap.js dist/index.js
 *
 * Why a separate entry point instead of an import at the top of `index.ts`:
 * instrumentation patches node's loading hooks, so it has to be installed before
 * undici/http (and therefore viem) are imported. An import inside `index.ts`
 * arrives after the module graph is already resolved and silently measures
 * nothing.
 *
 * Failure policy: this file never throws and never exits. If telemetry cannot
 * start, the worker starts anyway — a funds-settling process does not get taken
 * down by its observer.
 *
 * @module otel-bootstrap
 */

import { describeMisconfiguration, resolveTelemetryConfig, startTelemetry } from './infra/otel.js';

function warn(payload: Record<string, unknown>): void {
  // No logger import here on purpose: the logger brings its own OTLP transport,
  // and a bootstrap that depends on logging to report a logging problem is a
  // circular dependency waiting to bite at startup.
  console.warn(JSON.stringify({ timestamp: new Date().toISOString(), ...payload }));
}

const misconfigured = describeMisconfiguration(process.env);
if (misconfigured.length > 0) {
  warn({
    action: 'otel:endpoint_rejected',
    level: 'warn',
    variables: misconfigured,
    hint: 'Expected an http(s) URL; telemetry is disabled until it is fixed',
  });
}

const telemetry = startTelemetry(resolveTelemetryConfig(process.env), warn);

// Keep the handle reachable for tests and tooling without starting anything else.
export default telemetry;
