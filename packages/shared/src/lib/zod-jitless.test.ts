import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { configureZodJitless } from './zod-jitless';

describe('configureZodJitless', () => {
  it('sets the zod global config to jitless', () => {
    configureZodJitless();

    expect(z.core.config().jitless).toBe(true);
  });
});
