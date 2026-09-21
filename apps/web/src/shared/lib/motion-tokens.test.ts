import { describe, expect, it } from 'vitest';
import { motionTokens } from './motion-tokens';

describe('motionTokens', () => {
  describe('easing', () => {
    it('exports four named easing curves as const tuples', () => {
      expect(motionTokens.easing).toEqual(
        expect.objectContaining({
          respond: [0.0, 0.0, 0.2, 1.0],
          exit: [0.4, 0.0, 1.0, 1.0],
          announce: [0.34, 1.56, 0.64, 1.0],
          snap: [0.12, 0.0, 0.08, 1.0],
        }),
      );
      expect(motionTokens.easing.exit).toEqual([0.4, 0.0, 1.0, 1.0]);
      expect(motionTokens.easing.announce).toEqual([0.34, 1.56, 0.64, 1.0]);
      expect(motionTokens.easing.snap).toEqual([0.12, 0.0, 0.08, 1.0]);
    });

    it('each easing curve is a 4-tuple (cubic-bezier)', () => {
      for (const curve of Object.values(motionTokens.easing)) {
        expect(curve).toHaveLength(4);
        curve.forEach((v) => {
          expect(typeof v).toBe('number');
        });
      }
    });
  });

  describe('duration', () => {
    it('exports four named duration tokens in milliseconds', () => {
      expect(motionTokens.duration).toEqual({
        fast: 150,
        normal: 250,
        slow: 400,
        dramatic: 600,
      });
    });

    it('durations follow ascending order (fast < normal < slow < dramatic)', () => {
      const { fast, normal, slow, dramatic } = motionTokens.duration;
      expect(fast).toBeLessThan(normal);
      expect(normal).toBeLessThan(slow);
      expect(slow).toBeLessThan(dramatic);
    });
  });

  it('top-level object is frozen (Object.freeze is shallow — nested objects rely on `as const` for compile-time protection)', () => {
    expect(Object.isFrozen(motionTokens)).toBe(true);
  });
});
