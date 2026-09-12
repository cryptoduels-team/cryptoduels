import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('assertMockMode', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('does NOT throw when NEXT_PUBLIC_MOCK_MODE is true even in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'true');

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('test-context')).not.toThrow();
  });

  it('throws when IS_MOCK_MODE is false (NEXT_PUBLIC_MOCK_MODE not set)', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', '');

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('test-context')).toThrow(/Mock code executed outside mock mode/);
  });

  it('throws when NEXT_PUBLIC_MOCK_MODE is "false"', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'false');

    const { assertMockMode } = await import('./env');
    expect(() => assertMockMode('test-context')).toThrow(/Mock code executed outside mock mode/);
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

describe('stringbool edge cases (C4 regression)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('handles "true" with trailing newline (Vercel env injection)', async () => {
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'true\n');
    const mod = await import('./env');
    expect(mod.IS_MOCK_MODE).toBe(true);
  });

  it('handles uppercase "TRUE"', async () => {
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'TRUE');
    const mod = await import('./env');
    expect(mod.IS_MOCK_MODE).toBe(true);
  });

  it('handles "1" as truthy', async () => {
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', '1');
    const mod = await import('./env');
    expect(mod.IS_MOCK_MODE).toBe(true);
  });

  it('handles "0" as falsy', async () => {
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', '0');
    const mod = await import('./env');
    expect(mod.IS_MOCK_MODE).toBe(false);
  });

  it('handles undefined as falsy', async () => {
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', ''); // empty = unset
    const mod = await import('./env');
    expect(mod.IS_MOCK_MODE).toBe(false);
  });

  it('handles "false" as falsy', async () => {
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'false');
    const mod = await import('./env');
    expect(mod.IS_MOCK_MODE).toBe(false);
  });

  it('assertMockMode does NOT throw when trailing newline is trimmed', async () => {
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'true\n');
    const { assertMockMode } = await import('./env');
    // Without the trim fix, this would throw because 'true\n' fails stringbool
    expect(() => assertMockMode('test-newline')).not.toThrow();
  });
});
