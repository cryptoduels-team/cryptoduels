import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('assertMockMode', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    // Reset module registry so IS_MOCK_MODE is re-evaluated on each import
    vi.resetModules();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('throws when NODE_ENV is "production" and window exists', async () => {
    process.env.NODE_ENV = 'production';
    process.env.NEXT_PUBLIC_MOCK_MODE = 'true';

    // jsdom provides `window` by default, so the production guard triggers
    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('test-context')).toThrow(
      /Mock mode is DISABLED in production builds/,
    );
  });

  it('throws when IS_MOCK_MODE is false (NEXT_PUBLIC_MOCK_MODE not set)', async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.NEXT_PUBLIC_MOCK_MODE;

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('test-context')).toThrow(
      /Mock code executed outside mock mode/,
    );
  });

  it('throws when NEXT_PUBLIC_MOCK_MODE is "false"', async () => {
    process.env.NODE_ENV = 'test';
    process.env.NEXT_PUBLIC_MOCK_MODE = 'false';

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('test-context')).toThrow(
      /Mock code executed outside mock mode/,
    );
  });

  it('does NOT throw when IS_MOCK_MODE is true and NODE_ENV is not production', async () => {
    process.env.NODE_ENV = 'test';
    process.env.NEXT_PUBLIC_MOCK_MODE = 'true';

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('test-context')).not.toThrow();
  });

  it('includes context string in error message', async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.NEXT_PUBLIC_MOCK_MODE;

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('MyMockModule')).toThrow(/MyMockModule/);
  });
});
