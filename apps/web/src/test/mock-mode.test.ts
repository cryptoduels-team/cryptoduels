/**
 * `importWithMockMode` is the seam seventeen suites need: `IS_MOCK_MODE` is a
 * module-level constant, so selecting a branch means changing the env and loading
 * a fresh module graph, not toggling a value the test injected.
 */
import { describe, expect, it } from 'vitest';
import { importWithMockMode, resetMockMode } from './mock-mode.js';

describe('importWithMockMode', () => {
  it('loads the module with mock mode ON', async () => {
    try {
      const mod = await importWithMockMode<{ IS_MOCK_MODE: boolean }>('@/shared/lib/env', true);

      expect(mod.IS_MOCK_MODE).toBe(true);
    } finally {
      resetMockMode();
    }
  });

  it('loads the module with mock mode OFF', async () => {
    try {
      const mod = await importWithMockMode<{ IS_MOCK_MODE: boolean }>('@/shared/lib/env', false);

      expect(mod.IS_MOCK_MODE).toBe(false);
    } finally {
      resetMockMode();
    }
  });

  it('gives each call the mode it asked for, in either order', async () => {
    try {
      const off = await importWithMockMode<{ IS_MOCK_MODE: boolean }>('@/shared/lib/env', false);
      const on = await importWithMockMode<{ IS_MOCK_MODE: boolean }>('@/shared/lib/env', true);

      expect(off.IS_MOCK_MODE).toBe(false);
      expect(on.IS_MOCK_MODE).toBe(true);
    } finally {
      resetMockMode();
    }
  });

  it('resetMockMode clears the stubbed env', async () => {
    await importWithMockMode('@/shared/lib/env', false);
    resetMockMode();

    // The suite-level config sets NEXT_PUBLIC_MOCK_MODE=true, so after the reset
    // the module must see that value again, not the stub.
    const mod = (await import('@/shared/lib/env')) as { IS_MOCK_MODE: boolean };
    expect(mod.IS_MOCK_MODE).toBe(true);
  });
});
