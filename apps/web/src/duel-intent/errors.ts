/**
 * Maps on-chain custom error names to human-readable messages.
 *
 * Error names are derived verbatim from CryptoDuelsVaultIntents.sol and its
 * parents. This is the only place where contract → UI error mapping lives so
 * a single edit updates every consumer (hooks + panel).
 *
 * The visible strings are Spanish: repository policy is that every message a
 * player reads is Spanish, while identifiers and comments stay English.
 */

// ── Error name constants (mirrors the Solidity errors) ──────────────────────

/** `InsufficientBalance` — thrown by the vault when the player's balance is too low. */
export const INSUFFICIENT_BALANCE = 'InsufficientBalance';

/** `PlayerInDuel` — player already has an active duel. */
export const PLAYER_IN_DUEL = 'PlayerInDuel';

/** `VrfFeeRequired` — a chance game duel requires msg.value > 0. */
export const VRF_FEE_REQUIRED = 'VrfFeeRequired';

/**
 * `TooManyOpenIntents` — player already has the maximum (3) open intents.
 * The contract reverts with `TooManyOpenIntents(count, max)`.
 */
export const TOO_MANY_OPEN_INTENTS = 'TooManyOpenIntents';

/** `TierNotActive` — the selected tier is disabled by the admin. */
export const TIER_NOT_ACTIVE = 'TierNotActive';

/** `InvalidTier` — tier 0 or a tier that doesn't exist (amount == 0). */
export const INVALID_TIER = 'InvalidTier';

/** `IntentNotOpen` — the intent was already cancelled or expired. */
export const INTENT_NOT_OPEN = 'IntentNotOpen';

/** `CannotJoinOwnIntent` — a player tries to join their own intent. */
export const CANNOT_JOIN_OWN_INTENT = 'CannotJoinOwnIntent';

/** `IntentExpired` — the intent's TTL has passed. */
export const INTENT_EXPIRED = 'IntentExpired';

/** `RonNotAcceptedForSkillGames` — RON sent on a skill game. */
export const RON_NOT_ACCEPTED_FOR_SKILL_GAMES = 'RonNotAcceptedForSkillGames';

// ── Error message map ──────────────────────────────────────────────────────

const ERROR_MESSAGES: Record<string, string> = {
  [INSUFFICIENT_BALANCE]: 'No tienes saldo suficiente. Deposita USDC primero.',
  [PLAYER_IN_DUEL]: 'Ya tienes un duelo activo.',
  [VRF_FEE_REQUIRED]:
    'Falta la comisión de VRF. Asegúrate de que tu wallet envía RON con la transacción.',
  [TOO_MANY_OPEN_INTENTS]:
    'Ya tienes 3 intents abiertos. Espera a que uno se complete o cancela uno.',
  [TIER_NOT_ACTIVE]: 'Este nivel está desactivado ahora mismo.',
  [INVALID_TIER]: 'Nivel no válido. Elige otro.',
  [INTENT_NOT_OPEN]: 'Este intent ya no está abierto.',
  [CANNOT_JOIN_OWN_INTENT]: 'No puedes unirte a tu propio intent.',
  [INTENT_EXPIRED]: 'Este intent ya expiró.',
  [RON_NOT_ACCEPTED_FOR_SKILL_GAMES]:
    'Los juegos de habilidad no aceptan RON. Intenta de nuevo sin RON.',
};

/**
 * True when the value carries a `cause` property.
 *
 * viem's `BaseError` exposes `cause` to build its chain; a plain `Error` does
 * not. Narrowing here is what removes the `@ts-expect-error` that used to sit on
 * the walk below — the suppression would equally have hidden a genuine mistake,
 * such as reading `cause` off a primitive.
 */
function hasCause(value: unknown): value is { cause?: unknown } {
  return typeof value === 'object' && value !== null && 'cause' in value;
}

/**
 * Map a Solidity revert message to a user-friendly string.
 *
 * viem/wagmi serialises revert messages as substrings (e.g.
 * `"reverted with reason string 'InsufficientBalance(...)"`).
 * We match the error name inside the message.
 */
export function parseIntentError(err: unknown): string {
  // User cancelled the tx — walk viem cause chain for reliability.
  if (err instanceof Error && err.message.includes('User rejected')) {
    return 'Transacción cancelada.';
  }

  if (!(err instanceof Error)) {
    return 'La transacción falló. Inténtalo de nuevo.';
  }

  // Walk viem's cause chain (path A) — the only reliable way to detect
  // viem error types: substring matching on the top-level message fails
  // when errors are wrapped (ContractFunctionExecutionError).
  let current: unknown = err;
  while (current) {
    if (current instanceof Error) {
      const msg = current.message;

      for (const [name, message] of Object.entries(ERROR_MESSAGES)) {
        if (msg.includes(name)) {
          return message;
        }
      }

      if (msg.includes('reverted') || msg.includes('execution reverted')) {
        return 'La transacción fue rechazada. Inténtalo de nuevo.';
      }
    }
    // viem's BaseError exposes `cause`; a plain Error does not. Narrowing with a
    // type guard keeps the walk honest without suppressing the compiler: the
    // previous `@ts-expect-error` would have hidden a real mistake here (for
    // example reading `cause` off something that is not an object at all).
    current = hasCause(current) ? (current.cause ?? null) : null;
  }

  return 'La transacción falló. Inténtalo de nuevo.';
}
