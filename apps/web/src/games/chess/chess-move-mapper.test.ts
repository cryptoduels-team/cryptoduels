import type { Square } from 'chess.js';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { mapMoveTargets } from './chess-move-mapper';

describe('mapMoveTargets', () => {
  it('MT.1: pawn in initial position — both pushes, isCapture false', () => {
    const game = new Chess();
    const targets = mapMoveTargets(game, 'e2');

    expect(targets).toHaveLength(2);
    expect(targets).toEqual(
      expect.arrayContaining([
        { to: 'e3', isCapture: false },
        { to: 'e4', isCapture: false },
      ]),
    );
  });

  it('MT.2: knight in initial position — no captures available', () => {
    const game = new Chess();
    const targets = mapMoveTargets(game, 'g1');

    expect(targets).toEqual([
      { to: 'f3', isCapture: false },
      { to: 'h3', isCapture: false },
    ]);
  });

  it('MT.3: pawn taking an enemy pawn on an occupied square — isCapture true', () => {
    const game = new Chess('4k3/8/8/1p6/P7/8/8/4K3 w - - 0 1');

    // Sanity on the real library: chess.js itself reports the b5 move as a capture.
    const raw = game.moves({ square: 'a4', verbose: true }).find((m) => m.to === 'b5');
    expect(raw?.captured).toBe('p');

    const targets = mapMoveTargets(game, 'a4');

    expect(targets).toHaveLength(2);
    expect(targets).toEqual(
      expect.arrayContaining([
        { to: 'a5', isCapture: false },
        { to: 'b5', isCapture: true },
      ]),
    );
  });

  it('MT.4: knight capturing an enemy piece — isCapture true', () => {
    const game = new Chess('4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1');
    const targets = mapMoveTargets(game, 'f3');

    // Knight on f3 has 7 destinations; e1 is occupied by the own king.
    expect(targets).toHaveLength(7);
    expect(targets).toEqual(
      expect.arrayContaining([
        { to: 'e5', isCapture: true },
        { to: 'g5', isCapture: false },
      ]),
    );
  });

  it('MT.5: en passant maps to isCapture false — target square is visually empty', () => {
    const game = new Chess();
    game.move({ from: 'd2', to: 'd4' });
    game.move({ from: 'b7', to: 'b6' });
    game.move({ from: 'd4', to: 'd5' });
    game.move({ from: 'e7', to: 'e5' });

    // Sanity on the real library: chess.js flags the e6 move as a pawn capture,
    // which is exactly the case the mapper must downgrade to a dot.
    const ep = game.moves({ square: 'd5', verbose: true }).find((m) => m.to === 'e6');
    expect(ep?.flags).toContain('e');
    expect(ep?.captured).toBe('p');

    const targets = mapMoveTargets(game, 'd5');

    expect(targets).toHaveLength(2);
    expect(targets).toEqual(
      expect.arrayContaining([
        { to: 'd6', isCapture: false },
        { to: 'e6', isCapture: false },
      ]),
    );
  });

  it('MT.6: `to` values match the set of legal target squares chess.js reports', () => {
    const game = new Chess();
    const square: Square = 'b1';
    const legalTargets = game
      .moves({ square, verbose: true })
      .map((m) => m.to)
      .sort();
    const mappedTargets = mapMoveTargets(game, square)
      .map((t) => t.to)
      .sort();

    expect(mappedTargets).toEqual(['a3', 'c3']);
    expect(mappedTargets).toEqual(legalTargets);
  });

  it('MT.7: square without a piece of the side to move — no targets', () => {
    const game = new Chess();
    expect(mapMoveTargets(game, 'e7')).toEqual([]);
  });
});
