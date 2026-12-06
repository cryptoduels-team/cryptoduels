/**
 * Maps on-chain custom error names (queue path) to human-readable messages.
 *
 * Error names are derived verbatim from CryptoDuelsVault.sol. This is the only
 * place where contract → UI error mapping lives so a single edit updates every
 * consumer (hooks + panel).
 *
 * Visible strings are Spanish. Comments and identifiers stay English.
 */

// ── "Tx sent, verify on-chain" messages ────────────────────────────────────

/**
 * Messages for a write that LEFT the wallet but whose confirmation could not
 * be verified (RPC failure while waiting for the receipt, or an unexpected
 * receipt shape). The tx hash is kept and no retry is offered: if the write
 * confirmed on-chain, retrying reverts.
 */
export const QUEUE_TX_SENT_MESSAGE =
  'La transacción se ha enviado. Comprueba su estado en el explorador; la app se actualizará cuando la red la confirme.';

export const CREATE_DUEL_TX_SENT_MESSAGE =
  'La transacción se ha enviado. Comprueba su estado en el explorador; si se confirma, el duelo ya existe en la cadena y la app lo mostrará cuando llegue el emparejamiento.';

/**
 * A mined-but-reverted write: the tx is on-chain (the player can verify it in
 * the explorer) and the retry is safe — the write never landed.
 */
export const TX_REVERTED_MESSAGE = 'La transacción se revirtió. Inténtalo de nuevo.';

// ── Error message map ──────────────────────────────────────────────────────

const QUEUE_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  AlreadyQueued: 'Ya estás en la cola. Espera a ser emparejado o renueva tu entrada.',
  InsufficientBalance: 'No tienes saldo suficiente. Deposita USDC primero.',
  PlayerInDuel: 'Ya tienes un duelo activo.',
  TierNotActive: 'Este nivel está desactivado ahora mismo.',
  EnforcedPause: 'El sistema está en pausa temporalmente. Inténtalo de nuevo más tarde.',
  NotReady:
    'La entrada de alguno de los dos jugadores ya expiró. Se re-encolará automáticamente — no tienes que hacer nada.',
  QueueAmountMismatch:
    'El nivel de la apuesta ya no coincide. Se re-encolará automáticamente — no tienes que hacer nada.',
  InvalidGameType: 'Tipo de juego no válido. Elige otro.',
};

/**
 * Stale-nonce rejection (load-balanced RPC: the node that takes the broadcast
 * already counted a previous TX that slower nodes had not served). Retryable —
 * the tx never left the wallet, so the message must not read as a revert.
 */
const NONCE_STALE_MESSAGE =
  'La red está sincronizando el estado de tu cuenta. Espera unos segundos e inténtalo de nuevo.';

function hasCause(value: unknown): value is { cause?: unknown } {
  return typeof value === 'object' && value !== null && 'cause' in value;
}

const MAX_CAUSE_DEPTH = 32;

function* errorChain(start: unknown): Generator<Error> {
  let current = start;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current instanceof Error; depth++) {
    yield current;
    current = hasCause(current) ? (current.cause ?? null) : null;
  }
}

// ── Duel recovery error map ──────────────────────────────────────────────

const DUEL_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  DuelNotActive:
    'El duelo ya no está activo — otro jugador o el sistema ya lo resolvió. Actualiza la página.',
  DuelExpiredTooEarly:
    'Aún no pasan los 15 minutos del duelo. Espera un poco e inténtalo de nuevo.',
};

function firstUserRejection(chain: readonly Error[]): string | null {
  for (const link of chain) {
    if (link.message.includes('User rejected')) return 'Transacción cancelada.';
  }
  return null;
}

function firstMappedError(
  chain: readonly Error[],
  map: Readonly<Record<string, string>>,
): string | null {
  for (const link of chain) {
    for (const [name, message] of Object.entries(map)) {
      if (link.message.includes(name)) return message;
    }
  }
  return null;
}

/**
 * Map a Solidity revert on the duel-recovery path to a user-friendly Spanish
 * string. Similar error-chain pattern to `parseQueueError`, with a simpler
 * message map: only the duel-recovery errors differ from the generic fallback.
 */
export function parseDuelError(err: unknown): string {
  if (!(err instanceof Error)) {
    return 'La transacción falló. Inténtalo de nuevo.';
  }
  const chain = [...errorChain(err)];
  return (
    firstUserRejection(chain) ??
    firstMappedError(chain, DUEL_ERROR_MESSAGES) ??
    'La transacción falló. Inténtalo de nuevo.'
  );
}

/**
 * Map a Solidity revert to a user-friendly Spanish string.
 *
 * viem/wagmi serialises revert messages as substrings (e.g.
 * `"reverted with reason string 'AlreadyQueued(...)"`).
 * We match the error name inside the message.
 */
export function parseQueueError(err: unknown): string {
  if (!(err instanceof Error)) {
    return 'La transacción falló. Inténtalo de nuevo.';
  }

  const chain = [...errorChain(err)];

  // Wallet cancellation first: a rejected signature must read as a deliberate
  // "no", never as a failure of the system.
  for (const link of chain) {
    if (link.message.includes('User rejected')) {
      return 'Transacción cancelada.';
    }
  }

  for (const link of chain) {
    const msg = link.message;

    if (msg.includes('lower than the current nonce')) {
      return NONCE_STALE_MESSAGE;
    }

    for (const [name, message] of Object.entries(QUEUE_ERROR_MESSAGES)) {
      if (msg.includes(name)) {
        return message;
      }
    }

    if (msg.includes('reverted') || msg.includes('execution reverted')) {
      return 'Error en la ejecución on-chain. Inténtalo de nuevo.';
    }
  }

  return 'La transacción falló. Inténtalo de nuevo.';
}
