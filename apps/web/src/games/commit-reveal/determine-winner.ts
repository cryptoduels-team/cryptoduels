/**
 * Rock-Paper-Scissors winner determination.
 *
 * Implements the exact same parity rule as the CommitRevealResolver contract:
 *   P1 wins when (c2 + 1) % 3 === c1
 *
 * Choices: 0 = Rock, 1 = Paper, 2 = Scissors
 *
 * Outcome table:
 *   | P1 \ P2 | Rock(0) | Paper(1) | Scissors(2) |
 *   |---------|---------|----------|-------------|
 *   | Rock(0) | Tie     | P2 wins  | P1 wins     |
 *   | Paper(1)| P1 wins | Tie      | P2 wins     |
 *   | Sciss(2)| P2 wins | P1 wins  | Tie         |
 *
 * Verification:
 *   - Rock(0) beats Scissors(2): (2+1)%3=0 === 0 → P1 wins ✓
 *   - Paper(1) beats Rock(0):    (0+1)%3=1 === 1 → P1 wins ✓
 *   - Scissors(2) beats Paper(1): (1+1)%3=2 === 2 → P1 wins ✓
 *
 * @see commit-reveal-games/references/rules.yaml §determine-winner-parity
 */

export type Choice = 0 | 1 | 2;

/**
 * Determine the winner of a Rock-Paper-Scissors round.
 *
 * @param choice1 Player 1's choice (0=Rock, 1=Paper, 2=Scissors).
 * @param choice2 Player 2's choice (0=Rock, 1=Paper, 2=Scissors).
 * @returns The winning player: 1 for player 1, 2 for player 2.
 *          Ties break to player 1 (deterministic; contract uses block.prevrandao).
 */
export function determineWinner(choice1: Choice, choice2: Choice): 1 | 2 {
  if (choice1 === choice2) {
    // Tie: contract uses block.prevrandao for randomness.
    // The client has no access to the block — we use a deterministic
    // fallback (player 1 wins on tie). The parity test must verify
    // that the contract's tiebreak doesn't affect the outcome table
    // (it only affects same-choice draws).
    return 1;
  }

  // P1 wins when (c2 + 1) % 3 === c1
  // This encodes: P1's choice must be the one that beats P2's choice.
  // Rock(0) beats Scissors(2): (2+1)%3=0 === 0 → true → P1 wins
  // Paper(1) beats Rock(0):    (0+1)%3=1 === 1 → true → P1 wins
  // Scissors(2) beats Paper(1): (1+1)%3=2 === 2 → true → P1 wins
  return (choice2 + 1) % 3 === choice1 ? 1 : 2;
}

/**
 * Human-readable choice labels.
 */
export const CHOICE_LABELS = ['Piedra', 'Papel', 'Tijeras'] as const;

/**
 * Get a display label for a choice value.
 */
export function getChoiceLabel(choice: Choice): string {
  return CHOICE_LABELS[choice];
}

/**
 * Check if choice1 beats choice2 directly (without the modulo formula).
 * Useful for UI display of "X beats Y".
 *
 * @returns true if choice1 defeats choice2.
 */
export function beats(choice1: Choice, choice2: Choice): boolean {
  return (choice2 + 1) % 3 === choice1;
}
