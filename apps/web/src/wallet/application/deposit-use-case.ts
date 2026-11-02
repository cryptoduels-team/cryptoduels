/**
 * Deposit flow use case.
 *
 * Two decisions live here, both pure: whether the flow may start, and whether
 * the next step is the approval or the deposit itself. The hook keeps wagmi, the
 * reducer, the effects and the query client — that is the adapter.
 */

import { vaultPreflight } from './preflight';

/** Which action follows the preflight — a decision, not an effect. */
export type NextDepositStep = 'approve' | 'deposit';

/** Either the reason to stop, or the facts that were proven, narrowed. */
export type DepositPreflight<Client> =
  | { ok: false; error: string }
  | {
      ok: true;
      address: `0x${string}`;
      publicClient: Client;
      vaultAddress: `0x${string}`;
      usdcAddress: `0x${string}`;
    };

/** Facts the deposit flow must satisfy before it may touch the chain. */
export interface DepositPreconditions<Client> {
  address: `0x${string}` | undefined;
  publicClient: Client | undefined;
  usdcAddress: `0x${string}` | undefined;
  vaultAddress: `0x${string}` | undefined;
  usdcBalance: bigint | undefined;
  amount: bigint;
}

/**
 * Decide whether the deposit flow may proceed.
 *
 * The shared vault checks come first, then the two things only a deposit needs:
 * a USDC address to approve, and enough balance to cover the amount. The balance
 * check is a courtesy — the chain is the authority — but it saves a wallet
 * prompt that was always going to fail.
 */
export function preflightGuard<Client>(
  facts: DepositPreconditions<Client>,
): DepositPreflight<Client> {
  const base = vaultPreflight({
    address: facts.address,
    publicClient: facts.publicClient,
    vaultAddress: facts.vaultAddress,
  });
  if (!base.ok) return base;

  if (!facts.usdcAddress) {
    return { ok: false, error: 'Configuración incompleta: dirección del USDC no configurada' };
  }
  if (facts.usdcBalance !== undefined && facts.amount > facts.usdcBalance) {
    return { ok: false, error: 'Saldo USDC insuficiente' };
  }

  return { ...base, usdcAddress: facts.usdcAddress };
}

/**
 * Determine the next action step given the allowance.
 *
 * Returns `'approve'` when the allowance is insufficient, `'deposit'` otherwise.
 * Approvals are exact, never unlimited, so an insufficient allowance always
 * means one more signature.
 */
export function computeNextDepositStep(
  currentAllowance: bigint | undefined,
  amount: bigint,
): NextDepositStep {
  return currentAllowance === undefined || currentAllowance < amount ? 'approve' : 'deposit';
}
