/**
 * Spring presets carry the same 300 ms ceiling as the duration tokens: "Mantén la
 * mayoría de las animaciones de UI bajo 300 ms".
 *
 * Stiffness-based presets (`press`, `release`) are exempt by construction: they
 * answer in well under 100 ms and are not described by a duration.
 */
import { describe, expect, it } from 'vitest';
import { spring } from './motion';

describe('spring presets', () => {
  it('every duration-based preset answers within 300 ms of visual duration', () => {
    for (const [name, preset] of Object.entries(spring)) {
      if (!('duration' in preset)) continue;
      expect(preset.duration, `${name} exceeds the 300 ms ceiling`).toBeLessThanOrEqual(0.3);
    }
  });

  it('the press preset stays stiffness-based so the response can be under 100 ms', () => {
    expect(spring.press).toHaveProperty('stiffness');
    expect(spring.press).not.toHaveProperty('duration');
  });
});
