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

// ── Error message map ──────────────────────────────────────────────────────

/**
 * Solidity custom error name -> message the player reads.
 *
 * The keys are the `CryptoDuelsVaultIntents.sol` error names verbatim (see the
 * file header). They were previously ten exported constants used only as
 * computed keys here — indirection with no second reader, since nothing ever
 * imported them. The literal says the same thing once.
 */
const ERROR_MESSAGES: Record<string, string> = {
  InsufficientBalance: 'No tienes saldo suficiente. Deposita USDC primero.',
  PlayerInDuel: 'Ya tienes un duelo activo.',
  VrfFeeRequired:
    'Falta la comisión de VRF. Asegúrate de que tu wallet envía RON con la transacción.',
  TooManyOpenIntents: 'Ya tienes 3 intents abiertos. Espera a que uno se complete o cancela uno.',
  TierNotActive: 'Este nivel está desactivado ahora mismo.',
  InvalidTier: 'Nivel no válido. Elige otro.',
  IntentNotOpen: 'Este intent ya no está abierto.',
  CannotJoinOwnIntent: 'No puedes unirte a tu propio intent.',
  IntentExpired: 'Este intent ya expiró.',
  RonNotAcceptedForSkillGames: 'Los juegos de habilidad no aceptan RON. Intenta de nuevo sin RON.',
  // Declared in GameResolver.sol and CryptoDuelsVaultAdmin.sol, and reachable: the
  // intent flow takes gameType from the client, so a bad value reverts here.
  InvalidGameType: 'Tipo de juego no válido. Elige otro.',
  // Declared in CryptoDuelsVaultAdmin.sol. Cancel and expire are player-initiated,
  // so both are reachable: one when the wallet is not the owner, one on the race
  // between the UI deciding an intent expired and the chain still accepting it.
  NotIntentOwner: 'Este intent no es tuyo, no puedes cancelarlo.',
  IntentNotExpired: 'Este intent todavía no ha expirado. Espera a que venza.',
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
 * Every `Error` in the `cause` chain, outermost first.
 *
 * viem wraps a wallet rejection inside `ContractFunctionExecutionError`, so the
 * text being looked for is usually one level down, never at the top.
 *
 * Bounded on purpose: `Error.cause` is typed `unknown`, so nothing stops a chain
 * from pointing back at itself, and a self-referencing `cause` would spin this
 * loop forever on a user-facing path.
 */
const MAX_CAUSE_DEPTH = 32;

function* errorChain(start: unknown): Generator<Error> {
  let current = start;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current instanceof Error; depth++) {
    yield current;
    current = hasCause(current) ? (current.cause ?? null) : null;
  }
}

/**
 * Map a Solidity revert message to a user-friendly string.
 *
 * viem/wagmi serialises revert messages as substrings (e.g.
 * `"reverted with reason string 'InsufficientBalance(...)"`).
 * We match the error name inside the message.
 */
export function parseIntentError(err: unknown): string {
  if (!(err instanceof Error)) {
    return 'La transacción falló. Inténtalo de nuevo.';
  }

  // Two passes over one collection, because the two answers are ordered by
  // meaning, not by depth: a wallet rejection beats any revert text wherever it
  // sits in the chain. A single pass could match an outer "reverted" before
  // reaching a nested "User rejected". The previous code claimed to walk the
  // chain for this and only read the top-level message, so a wrapped rejection
  // showed as a generic failure.
  const chain = [...errorChain(err)];

  for (const link of chain) {
    if (link.message.includes('User rejected')) {
      return 'Transacción cancelada.';
    }
  }

  for (const link of chain) {
    const msg = link.message;

    for (const [name, message] of Object.entries(ERROR_MESSAGES)) {
      if (msg.includes(name)) {
        return message;
      }
    }

    if (msg.includes('reverted') || msg.includes('execution reverted')) {
      return 'La transacción fue rechazada. Inténtalo de nuevo.';
    }
  }

  return 'La transacción falló. Inténtalo de nuevo.';
}
