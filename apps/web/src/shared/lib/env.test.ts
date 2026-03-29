import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('assertMockMode', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('throws when NODE_ENV is "production" and window exists', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'true');

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('test-context')).toThrow(
      /Mock mode is DISABLED in production builds/,
    );
  });

  it('throws when IS_MOCK_MODE is false (NEXT_PUBLIC_MOCK_MODE not set)', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', '');

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('test-context')).toThrow(
      /Mock code executed outside mock mode/,
    );
  });

  it('throws when NEXT_PUBLIC_MOCK_MODE is "false"', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'false');

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('test-context')).toThrow(
      /Mock code executed outside mock mode/,
    );
  });

  it('does NOT throw when IS_MOCK_MODE is true and NODE_ENV is not production', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'true');

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('test-context')).not.toThrow();
  });

  it('includes context string in error message', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', '');

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('MyMockModule')).toThrow(/MyMockModule/);
  });
});
