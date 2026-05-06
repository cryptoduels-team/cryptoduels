/**
 * Pure validator for the USDC amount input field.
 *
 * Extracted from `apps/web/src/wallet/ui/AmountInput.tsx` so it can be exercised
 * with property-based tests independent of the React component lifecycle.
 *
 * Contract:
 *   - Accepts the empty string (field cleared) — the input must allow clearing.
 *   - Accepts digit-only strings (`"100"`) and digit + at most one period + up
 *     to TWO fractional digits (`"100.55"`, `"0.5"`, `"."`).
 *   - Rejects letters, signs, scientific notation, multiple dots, more than two
 *     fractional digits, internal whitespace and any other unicode garbage.
 *
 * NOTE: this function decides whether the keystroke is *typeable* into the field —
 * NOT whether the resulting amount is economically valid (>0, ≤ balance, etc).
 * That second-level validation happens at submit time.
 */

/** Regex literal used by the input component. Kept as a constant so the property tests can probe its shape. */
export const USDC_AMOUNT_INPUT_REGEX = /^\d*\.?\d{0,2}$/;

/**
 * Returns `true` iff `raw` would be accepted as the next value of the USDC
 * amount input field.
 */
export function isValidAmountInput(raw: string): boolean {
  if (raw === '') return true;
  return USDC_AMOUNT_INPUT_REGEX.test(raw);
}
