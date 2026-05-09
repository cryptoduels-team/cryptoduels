import { domMax } from 'framer-motion';
import { describe, expect, it } from 'vitest';
import features from '@/shared/lib/motion-features';

describe('motion-features', () => {
  it('default export is domMax (includes drag + layoutId animations)', () => {
    expect(features).toBe(domMax);
  });
});
