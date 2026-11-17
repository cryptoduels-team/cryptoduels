/**
 * Maps on-chain custom error names (queue path) to human-readable messages.
 *
 * Error names are derived verbatim from CryptoDuelsVault.sol. This is the only
 * place where contract → UI error mapping lives so a single edit updates every
 * consumer (hooks + panel).
 *
 * Visible strings are Spanish. Comments and identifiers stay English.
 */

// ── Error message map ──────────────────────────────────────────────────────

const QUEUE_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  AlreadyQueued: 'Ya estás en la cola. Espera a ser emparejado o renueva tu entrada.',
  InsufficientBalance: 'No tienes saldo suficiente. Deposita USDC primero.',
  PlayerInDuel: 'Ya tienes un duelo activo.',
  TierNotActive: 'Este nivel está desactivado ahora mismo.',
  EnforcedPause: 'El sistema está en pausa temporalmente. Inténtalo de nuevo más tarde.',
  NotReady: 'No puedes crear el duelo ahora. Espera a ser emparejado.',
  InvalidGameType: 'Tipo de juego no válido. Elige otro.',
};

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

  for (const link of chain) {
    if (link.message.includes('User rejected')) {
      return 'Transacción cancelada.';
    }
  }

  for (const link of chain) {
    const msg = link.message;

    for (const [name, message] of Object.entries(QUEUE_ERROR_MESSAGES)) {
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
