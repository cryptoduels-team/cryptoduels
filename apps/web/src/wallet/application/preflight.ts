/**
 * The preconditions every vault flow shares.
 *
 * Deposit and withdraw used to check the same three facts with their own copy of
 * the same three messages, and they also drifted: the same "configuration is
 * missing" condition told the player two different things. One function, one
 * wording, and the callers add only what their own flow requires.
 *
 * The result carries the values it validated. That is the point: a caller that
 * passes the check holds an address and a client it can use without asserting
 * its way past the compiler.
 */

/** Facts every vault flow needs before it may touch the chain. */
export interface VaultPreconditions<Client> {
  address: `0x${string}` | undefined;
  publicClient: Client | undefined;
  vaultAddress: `0x${string}` | undefined;
}

/** Either the reason to stop, or the facts that were proven, narrowed. */
export type VaultPreflight<Client> =
  | { ok: false; error: string }
  | { ok: true; address: `0x${string}`; publicClient: Client; vaultAddress: `0x${string}` };

/**
 * Decide whether a vault flow may start.
 *
 * Pure: it reads the facts it is given and returns a verdict. No clock, no
 * network, no waiting — so the decision can be tested without a wallet.
 */
export function vaultPreflight<Client>(facts: VaultPreconditions<Client>): VaultPreflight<Client> {
  if (!facts.address) return { ok: false, error: 'Billetera no conectada' };
  if (!facts.publicClient) {
    return {
      ok: false,
      error: 'Error de conexión con la red. Recarga la página e intenta de nuevo.',
    };
  }
  if (!facts.vaultAddress) {
    return { ok: false, error: 'Configuración incompleta: dirección del Vault no configurada' };
  }
  return {
    ok: true,
    address: facts.address,
    publicClient: facts.publicClient,
    vaultAddress: facts.vaultAddress,
  };
}
