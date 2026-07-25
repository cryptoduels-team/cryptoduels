/**
 * Tests for the game feedback Server Action.
 *
 * ap-09: Server Actions handle form mutations on the server.
 * Tests verify input validation, success paths, and error handling.
 */
import { describe, expect, it } from 'vitest';
import { submitGameFeedback } from './game-feedback.js';

describe('submitGameFeedback (ap-09)', () => {
  it('returns success with id for valid feedback', async () => {
    const formData = new FormData();
    formData.set('message', 'Great game!');

    const result = await submitGameFeedback(formData);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.id).toMatch(/^fb_/);
    }
  });

  it('rejects empty message', async () => {
    const formData = new FormData();
    formData.set('message', '');

    const result = await submitGameFeedback(formData);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('Message');
    }
  });

  it('rejects message over 1000 characters', async () => {
    const formData = new FormData();
    formData.set('message', 'x'.repeat(1001));

    const result = await submitGameFeedback(formData);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('long');
    }
  });

  it('accepts feedback with optional rating', async () => {
    const formData = new FormData();
    formData.set('message', 'Nice duel!');
    formData.set('rating', '5');

    const result = await submitGameFeedback(formData);

    expect(result.success).toBe(true);
  });

  it('accepts feedback with gameType', async () => {
    const formData = new FormData();
    formData.set('message', 'Coin flip was exciting');
    formData.set('gameType', 'coinflip');

    const result = await submitGameFeedback(formData);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.id).toMatch(/^fb_/);
    }
  });
});
