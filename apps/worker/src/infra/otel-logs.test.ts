import { describe, expect, it } from 'vitest';
import {
  createOtlpFailureReporter,
  createOtlpStreamOrUndefined,
  isOtlpEndpointMisconfigured,
  normalizeOtlpEndpointEnv,
  resolveOtlpLogsConfig,
} from './otel-logs.js';

describe('resolveOtlpLogsConfig', () => {
  it('is disabled with no OTel env set (the default state)', () => {
    expect(resolveOtlpLogsConfig({})).toBeUndefined();
    expect(resolveOtlpLogsConfig({ OTEL_SERVICE_NAME: 'worker' })).toBeUndefined();
  });

  it('accepts the per-signal logs endpoint (highest precedence)', () => {
    expect(
      resolveOtlpLogsConfig({
        OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://us-east-1.aws.edge.axiom.co/v1/logs',
        OTEL_EXPORTER_OTLP_ENDPOINT: 'https://other.example/v1',
      }),
    ).toEqual({ endpoint: 'https://us-east-1.aws.edge.axiom.co/v1/logs' });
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
      'a-host-without-a-scheme/v1/logs',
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

describe('normalizeOtlpEndpointEnv', () => {
  it('trims the endpoint variables in place', () => {
    const env: Record<string, string | undefined> = {
      OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: '  https://a.co/v1/logs  ',
      OTEL_EXPORTER_OTLP_ENDPOINT: ' https://b.co/v1 ',
    };
    normalizeOtlpEndpointEnv(env);
    expect(env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT).toBe('https://a.co/v1/logs');
    expect(env.OTEL_EXPORTER_OTLP_ENDPOINT).toBe('https://b.co/v1');
  });

  it('leaves clean values alone, ignores other keys and never creates a variable', () => {
    const env: Record<string, string | undefined> = {
      OTEL_EXPORTER_OTLP_ENDPOINT: 'https://b.co',
      UNRELATED: ' keep me ',
    };
    normalizeOtlpEndpointEnv(env);
    expect(env.OTEL_EXPORTER_OTLP_ENDPOINT).toBe('https://b.co');
    expect(env.UNRELATED).toBe(' keep me ');
    expect(env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT).toBeUndefined();
  });

  it('makes the validated value and the value the transport reads agree', () => {
    const env: Record<string, string | undefined> = {
      OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: ' https://a.co/v1/logs ',
    };
    normalizeOtlpEndpointEnv(env);
    expect(env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT).toBe(resolveOtlpLogsConfig(env)?.endpoint);
  });
});

describe('createOtlpStreamOrUndefined', () => {
  it('returns the stream and forwards later stream errors to onError', () => {
    let listener: ((err: unknown) => void) | undefined;
    const stream = {
      on: (_event: 'error', fn: (err: unknown) => void) => {
        listener = fn;
      },
    };
    const errors: unknown[] = [];
    const result = createOtlpStreamOrUndefined(
      () => stream,
      (err) => errors.push(err),
    );
    expect(result).toBe(stream);
    listener?.(new Error('export failed'));
    expect(errors).toHaveLength(1);
  });

  it('falls back to undefined when the transport cannot be built (stdout keeps working)', () => {
    const errors: unknown[] = [];
    const result = createOtlpStreamOrUndefined<{ on: () => void }>(
      () => {
        throw new Error('transport target not found');
      },
      (err) => errors.push(err),
    );
    expect(result).toBeUndefined();
    expect(errors).toHaveLength(1);
  });
});
