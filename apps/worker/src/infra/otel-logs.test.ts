import { describe, expect, it } from 'vitest';
import { isOtlpEndpointMisconfigured, resolveOtlpLogsConfig } from './otel-logs.js';

describe('resolveOtlpLogsConfig', () => {
  it('is disabled with no OTel env set (the default state)', () => {
    expect(resolveOtlpLogsConfig({})).toBeUndefined();
    expect(resolveOtlpLogsConfig({ OTEL_SERVICE_NAME: 'worker' })).toBeUndefined();
  });

  it('accepts the per-signal logs endpoint (highest precedence)', () => {
    expect(
      resolveOtlpLogsConfig({
        OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://api.axiom.co/v1/logs',
        OTEL_EXPORTER_OTLP_ENDPOINT: 'https://other.example/v1',
      }),
    ).toEqual({ endpoint: 'https://api.axiom.co/v1/logs' });
  });

  it('falls back to the generic OTLP endpoint', () => {
    expect(resolveOtlpLogsConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector:4318' })).toEqual(
      {
        endpoint: 'http://collector:4318',
      },
    );
  });

  it('trims whitespace and treats an empty value as unset', () => {
    expect(
      resolveOtlpLogsConfig({ OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: '  https://a.co/v1/logs ' }),
    ).toEqual({ endpoint: 'https://a.co/v1/logs' });
    expect(resolveOtlpLogsConfig({ OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: '   ' })).toBeUndefined();
  });

  it('rejects a non-URL, a non-http protocol and an unsupported scheme', () => {
    for (const bad of [
      'not-a-url',
      'ftp://host/logs',
      'javascript:alert(1)',
      'api.axiom.co/v1/logs',
    ]) {
      expect(resolveOtlpLogsConfig({ OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: bad })).toBeUndefined();
    }
  });

  it('distinguishes "not configured" from "configured but invalid"', () => {
    expect(isOtlpEndpointMisconfigured({})).toBe(false);
    expect(isOtlpEndpointMisconfigured({ OTEL_EXPORTER_OTLP_ENDPOINT: 'https://ok/v1' })).toBe(
      false,
    );
    expect(isOtlpEndpointMisconfigured({ OTEL_EXPORTER_OTLP_ENDPOINT: 'not-a-url' })).toBe(true);
  });
});
