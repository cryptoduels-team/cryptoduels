import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { hasMatingMaterial } from './mating-material';

describe('hasMatingMaterial', () => {
  it('HM.1: King alone — insufficient material', () => {
    const game = new Chess('8/8/8/8/4k3/8/8/4K3 w - - 0 1');
    expect(hasMatingMaterial(game, 'b')).toBe(false);
  });

  it('HM.2: King + Bishop — insufficient material', () => {
    const game = new Chess('8/8/8/8/4k3/2b5/8/4K3 w - - 0 1');
    expect(hasMatingMaterial(game, 'b')).toBe(false);
  });

  it('HM.3: King + Knight — insufficient material', () => {
    const game = new Chess('8/8/8/8/4k3/2n5/8/4K3 w - - 0 1');
    expect(hasMatingMaterial(game, 'b')).toBe(false);
  });

  it('HM.4: King + Queen — sufficient material', () => {
    const game = new Chess('8/8/8/8/4k3/2q5/8/4K3 w - - 0 1');
    expect(hasMatingMaterial(game, 'b')).toBe(true);
  });

  it('HM.5: King + Rook — sufficient material', () => {
    const game = new Chess('8/8/8/8/4k3/2r5/8/4K3 w - - 0 1');
    expect(hasMatingMaterial(game, 'b')).toBe(true);
  });

  it('HM.6: King + 2 Knights — sufficient material (2+ minors)', () => {
    const game = new Chess('8/8/8/8/4k3/2nn4/8/4K3 w - - 0 1');
    expect(hasMatingMaterial(game, 'b')).toBe(true);
  });
});
