import {
  BaseError,
  ContractFunctionExecutionError,
  InsufficientFundsError,
  UserRejectedRequestError,
} from 'viem';
import { describe, expect, it } from 'vitest';
import { parseWithdrawError, parseWriteError } from './parse-errors';

// ---------------------------------------------------------------------------
// Helpers: build the viem error shapes that reach the browser in two paths.
//
// Path A — direct (wagmi connector, e.g. Ronin Wallet extension):
//   viem throws BaseError subclass → useDepositFlow catch receives it directly.
//
// Path B — bridge (Saigon E2E, wallet-bridge sidecar):
//   viem throws → bridge's handleRpc catch converts via new Error(err.message)
//   → browser injectSaigonWallet throws new Error(json.error.message).
//   Result: a plain Error whose .message is the FULL verbose viem message.
// ---------------------------------------------------------------------------

/** Path A: UserRejectedRequestError wrapped in ContractFunctionExecutionError. */
function makeViemRejection(): ContractFunctionExecutionError {
  const inner = new UserRejectedRequestError(new Error('User rejected the request'));
  return new ContractFunctionExecutionError(inner, {
    abi: [],
    functionName: 'approve',
    args: [],
  });
}

/** Path B: bridge flattens ContractFunctionExecutionError(UserRejectedRequestError) to plain Error. */
function makeBridgeRejection(): Error {
  return new Error(makeViemRejection().message);
}

/** Path A: InsufficientFundsError as a viem BaseError (direct). */
function makeViemInsufficientFunds(): InsufficientFundsError {
  return new InsufficientFundsError();
}

/** Path B: bridge flattens InsufficientFundsError to plain Error with viem's verbose message. */
function makeBridgeInsufficientFunds(): Error {
  return new Error(makeViemInsufficientFunds().message);
}

describe('parseWriteError', () => {
  it('PE.1: returns cancellation message on User rejected', () => {
    const err = new Error('User rejected the request');
    expect(parseWriteError(err)).toBe('Transacción cancelada por el usuario');
  });

  it('PE.2: extracts revert reason when present', () => {
    const err = new Error('Transaction reverted\nreason: ERC20: transfer amount exceeds balance\n');
    expect(parseWriteError(err)).toBe('Contrato rechazó: ERC20: transfer amount exceeds balance');
  });

  it('PE.3: returns generic revert message when no reason match', () => {
    const err = new Error('execution reverted');
    expect(parseWriteError(err)).toBe('Transacción revertida');
  });

  it('PE.4: returns vault balance message on InsufficientBalance', () => {
    const err = new Error('InsufficientBalance()');
    expect(parseWriteError(err)).toBe('Saldo USDC insuficiente en el vault');
  });

  it('PE.5: returns active duel message on PlayerInDuel', () => {
    const err = new Error('PlayerInDuel()');
    expect(parseWriteError(err)).toBe('Ya tienes un duelo activo');
  });

  it('PE.6: returns gas message on insufficient funds', () => {
    const err = new Error('insufficient funds for gas');
    expect(parseWriteError(err)).toBe('RON insuficiente para gas');
  });

  it('PE.7: returns unknown error for non-Error inputs', () => {
    expect(parseWriteError('some string')).toBe('Error desconocido. Intenta nuevamente.');
    expect(parseWriteError(null)).toBe('Error desconocido. Intenta nuevamente.');
  });

  // ---
  // PE.8–PE.12: viem 2.x cause-chain cases (TDD-RED — these fail before the fix).
  // ---

  it('PE.8 [path-A]: viem UserRejectedRequestError in ContractFunctionExecutionError → cancellation', () => {
    // Direct viem error: BaseError subclass reachable via walk().
    const err = makeViemRejection();
    expect(parseWriteError(err)).toBe('Transacción cancelada por el usuario');
  });

  it('PE.9 [path-B]: bridge-flattened rejection (plain Error with verbose viem message) → cancellation', () => {
    // Bridge converts the BaseError to plain Error(baseError.message).
    // The verbose message contains "User rejected" — existing check should still pass.
    // This test documents the contract so a refactor cannot break it.
    const err = makeBridgeRejection();
    expect(parseWriteError(err)).toBe('Transacción cancelada por el usuario');
  });

  it('PE.10 [path-A]: viem InsufficientFundsError (BaseError, no "insufficient funds" substring) → gas message', () => {
    // SILENT-FAILURE BUG: InsufficientFundsError.message starts with "The total cost..."
    // which does NOT contain "insufficient funds" → falls to "Error desconocido".
    const err = makeViemInsufficientFunds();
    expect(parseWriteError(err)).toBe('RON insuficiente para gas');
  });

  it('PE.11 [path-B]: bridge-flattened InsufficientFundsError (plain Error, verbose message) → gas message', () => {
    // After bridge serialisation, .message is viem's verbose "The total cost..." string.
    // No "insufficient funds" substring → currently falls to "Error desconocido" (BUG).
    const err = makeBridgeInsufficientFunds();
    expect(parseWriteError(err)).toBe('RON insuficiente para gas');
  });

});

describe('parseWithdrawError', () => {
  it('PE.1: returns cancellation message on user rejected', () => {
    const err = new Error('user rejected the request');
    expect(parseWithdrawError(err)).toBe('Transacción cancelada por el usuario');
  });

  it('PE.3: returns contract revert message on reverted', () => {
    const err = new Error('execution reverted');
    expect(parseWithdrawError(err)).toBe('Transacción revertida por el contrato');
  });

  it('PE.4: returns vault balance message on InsufficientBalance', () => {
    const err = new Error('InsufficientBalance()');
    expect(parseWithdrawError(err)).toBe('Saldo insuficiente en el vault');
  });

  it('PE.6: returns gas message on insufficient funds', () => {
    const err = new Error('insufficient funds for gas');
    expect(parseWithdrawError(err)).toBe('RON insuficiente para gas');
  });

  it('PE.7: returns unknown error for non-Error inputs', () => {
    expect(parseWithdrawError(null)).toBe('Error desconocido. Intenta nuevamente.');
    expect(parseWithdrawError(undefined)).toBe('Error desconocido. Intenta nuevamente.');
  });

  // ---
  // PE.13–PE.15: viem 2.x cause-chain cases (TDD-RED).
  // ---

  it('PE.13 [path-A]: viem UserRejectedRequestError wrapped → cancellation', () => {
    const err = makeViemRejection();
    expect(parseWithdrawError(err)).toBe('Transacción cancelada por el usuario');
  });

  it('PE.14 [path-A]: viem InsufficientFundsError (BaseError) → gas message', () => {
    const err = makeViemInsufficientFunds();
    expect(parseWithdrawError(err)).toBe('RON insuficiente para gas');
  });

  it('PE.15 [path-B]: bridge-flattened InsufficientFundsError → gas message', () => {
    const err = makeBridgeInsufficientFunds();
    expect(parseWithdrawError(err)).toBe('RON insuficiente para gas');
  });

});
