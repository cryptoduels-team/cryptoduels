import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { configureZodJitless } from './zod-jitless';

describe('configureZodJitless', () => {
  it('sets the zod global config to jitless', () => {
    configureZodJitless();

    expect(z.core.config().jitless).toBe(true);
  });

  it('keeps schema parsing functional under jitless', () => {
    const schema = z.object({ name: z.string(), tier: z.number() });

    expect(schema.parse({ name: 'duel', tier: 2 })).toEqual({ name: 'duel', tier: 2 });
    expect(() => schema.parse({ name: 42, tier: 'x' })).toThrow(z.ZodError);
  });
});
