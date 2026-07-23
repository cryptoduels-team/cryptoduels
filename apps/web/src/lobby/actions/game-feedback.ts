'use server';

/**
 * Submit game feedback from the lobby.
 *
 * ap-09: Server Action pattern for form mutations in Next.js 16.
 * Validates input server-side before processing, returns a typed result.
 *
 * @security Input is validated with Zod before any processing.
 * Rejects empty or too-long messages to prevent spam.
 */

import { z } from 'zod';

const FeedbackSchema = z.object({
  message: z.string().min(1, 'Message is required').max(1000, 'Message too long'),
  gameType: z.string().optional(),
  rating: z.number().int().min(1).max(5).optional(),
});

export type FeedbackResult =
  | { success: true; id: string }
  | { success: false; error: string };

/**
 * Submit a game feedback message.
 * Returns success with a confirmation id, or an error message.
 */
export async function submitGameFeedback(
  formData: FormData,
): Promise<FeedbackResult> {
  try {
    const rawMessage = formData.get('message');
    const rawGameType = formData.get('gameType');
    const rawRating = formData.get('rating');

    const parsed = FeedbackSchema.safeParse({
      message: rawMessage,
      gameType: rawGameType ?? undefined,
      rating: rawRating ? Number(rawRating) : undefined,
    });

    if (!parsed.success) {
      const firstError = parsed.error.issues[0]?.message ?? 'Invalid input';
      return { success: false, error: firstError };
    }

    // TODO: persist feedback to database when backend is available
    // For now, just acknowledge receipt
    const id = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    return { success: true, id };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}