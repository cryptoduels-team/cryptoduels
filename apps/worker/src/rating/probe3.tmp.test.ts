import { describe, expect, it } from 'vitest';
import * as mod from './rating-engine.js';

describe('probe3', () => {
  it('shows module surface', () => {
    console.log('keys=', Object.keys(mod).join(','));
    console.log('FULL=', mod.updateRatings.toString());
    expect(true).toBe(true);
  });
});
