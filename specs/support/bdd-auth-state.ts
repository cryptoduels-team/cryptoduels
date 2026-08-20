/**
 * Estado simple de autenticación para BDD specs de auth-wallet.
 * Singleton compartido entre Given/When/Then; se resetea en cada escenario.
 */

/** AuthResult shape from SiweVerifier — inline to avoid cross-module imports. */
export interface AuthResult {
  success: boolean;
  address?: `0x${string}`;
}

/** BDDAuthHelper returned by bootBDDAuthHelper() in bdd-helpers.ts. */
export interface BDDAuthHelper {
  nonceManager: { generate(): Promise<string>; consume(nonce: string): Promise<string | null> };
  verifier: {
    verify(message: string, signature: string, nonce: string): Promise<AuthResult>;
    setMocks(opts: {
      parseFn?: (message: string) => Record<string, unknown>;
      verifyFn?: (args: { message: string; signature: string }) => Promise<boolean>;
    }): void;
    clearMocks(): void;
  };
  redis: { flushall(): Promise<string>; disconnect(): void; [key: string]: unknown };
}

export interface AuthState {
  walletConnected: boolean;
  walletChain: string;
  walletAddress: string | undefined;
  playerId: string | undefined;
  account0: string | undefined;
  account1: string | undefined;
  nonce: string | undefined;
  nonceConsumed: boolean;
  nonceExpired: boolean;
  siweSigned: boolean;
  siweSignature: string | undefined;
  siweExpired: boolean;
  signatureValid: boolean;
  signatureError: string | undefined;
  chainMismatch: boolean;
  jwtToken: string | undefined;
  jwtPayload: Record<string, unknown> | undefined;
  jwtPayloadSub: string | undefined;
  jwtPayloadAddress: string | undefined;
  jwtExpMs: number | undefined;
  jwtExpired: boolean;
  waypoint: boolean;
  waypointEmail: boolean;
  keyRevoked: boolean;
  keyId: string | undefined;
  sessionActive: boolean;
  sessionKey: string | undefined;
  sessionTtl: number | undefined;
  sessionLastActivityMinutes: number | undefined;
  sessionJti: string | undefined;
  sessionExpired: boolean;
  sessionTimedOut: boolean;
  logoutCalled: boolean;
  noWallet: boolean;
  noConnectedWallet: boolean;
  lastErrorCode: string | undefined;
  lastHttpStatus: number | undefined;
  lastRevertError: string | undefined;
  ip: string | undefined;
  oldIp: string | undefined;
  newIp: string | undefined;
  redisDown: boolean;
  redisAvailable: boolean;
  redisBalance: number | undefined;
  redisBalanceKey: string | undefined;
  multiConnectionCount: number;
  usdcBalance: number | undefined;
  vaultAllowance: number | undefined;
  vaultAllowancePostDeposit: number | undefined;
  vaultAddress: string | undefined;
  vaultMinWithdraw: number | undefined;
  cacheStale: boolean;
  availableBalance: number | undefined;
  pendingBalance: number | undefined;
  projectedBalance: number | undefined;
  onChainBalance: number | undefined;
  balancePublic: boolean;
  escrowedAmount: number | undefined;
  duelId: string | undefined;
  depositStatus: string | undefined;
  depositAmount: number | undefined;
  depositSatoshis: bigint | undefined;
  depositRejectionCount: number;
  withdrawAmount: number | undefined;
  withdrawSatoshis: bigint | undefined;
  vaultWithdrawn: boolean;
  vaultWithdrawPending: boolean;
  hasActiveDuel: boolean;
  txHash: string | undefined;
  blockNumber: number | undefined;
  txConfirmed: boolean;
  txReverted: boolean;
  microDepositSatoshis: number | undefined;
  concurrentDeposits: number;
  notifications: Array<{ type: string; payload: Record<string, unknown> }>;
  eventsFired: Array<{ event: string; action: string }>;
  onChainConfirmed: boolean;
  redisBalanceUpdated: boolean;
  playerNotified: boolean;
  balanceSource: 'cache' | 'on-chain' | undefined;
  balanceDiscrepancy: string | undefined;

  // ── Real verifier output (NEW — bdd-connect-auth-siwe) ─────────────
  authResult: AuthResult | undefined;
  verifierMessage: string | undefined;
  verifierSignature: string | undefined;
  verifierNonce: string | undefined;
  verifierChainId: number | undefined;

  // ── Nonce manager state (NEW — bdd-connect-auth-siwe) ─────────────
  nonceGenerated: string | undefined;
  nonceConsumedValue: string | null;

  // ── BDD helper reference (NEW — bdd-connect-auth-siwe) ────────────
  bddAuthHelper: BDDAuthHelper | undefined;
  /** Redis mock instance — set by Before hook for production-first BDD checks. */
  redis:
    | {
        get(key: string): Promise<string | null>;
        set(key: string, val: string, ...args: unknown[]): Promise<string>;
      }
    | undefined;
}

export function createAuthState(): AuthState {
  return {
    walletConnected: false,
    walletChain: 'Ronin',
    walletAddress: undefined,
    playerId: undefined,
    account0: undefined,
    account1: undefined,
    nonce: undefined,
    nonceConsumed: false,
    nonceExpired: false,
    siweSigned: false,
    siweSignature: undefined,
    siweExpired: false,
    signatureValid: false,
    signatureError: undefined,
    chainMismatch: false,
    jwtToken: undefined,
    jwtPayload: undefined,
    jwtPayloadSub: undefined,
    jwtPayloadAddress: undefined,
    jwtExpMs: undefined,
    jwtExpired: false,
    waypoint: false,
    waypointEmail: false,
    keyRevoked: false,
    keyId: undefined,
    sessionActive: false,
    sessionKey: undefined,
    sessionTtl: undefined,
    sessionLastActivityMinutes: undefined,
    sessionJti: undefined,
    sessionExpired: false,
    sessionTimedOut: false,
    logoutCalled: false,
    noWallet: false,
    noConnectedWallet: false,
    lastErrorCode: undefined,
    lastHttpStatus: undefined,
    lastRevertError: undefined,
    ip: undefined,
    oldIp: undefined,
    newIp: undefined,
    redisDown: false,
    redisAvailable: true,
    redisBalance: undefined,
    redisBalanceKey: undefined,
    multiConnectionCount: 1,
    usdcBalance: undefined,
    vaultAllowance: undefined,
    vaultAllowancePostDeposit: undefined,
    vaultAddress: undefined,
    vaultMinWithdraw: undefined,
    cacheStale: false,
    availableBalance: undefined,
    pendingBalance: undefined,
    projectedBalance: undefined,
    onChainBalance: undefined,
    balancePublic: false,
    escrowedAmount: undefined,
    duelId: undefined,
    depositStatus: undefined,
    depositAmount: undefined,
    depositSatoshis: undefined,
    depositRejectionCount: 0,
    withdrawAmount: undefined,
    withdrawSatoshis: undefined,
    vaultWithdrawn: false,
    vaultWithdrawPending: false,
    hasActiveDuel: false,
    txHash: undefined,
    blockNumber: undefined,
    txConfirmed: false,
    txReverted: false,
    microDepositSatoshis: undefined,
    concurrentDeposits: 0,
    notifications: [],
    eventsFired: [],
    onChainConfirmed: false,
    redisBalanceUpdated: false,
    playerNotified: false,
    balanceSource: undefined,
    balanceDiscrepancy: undefined,
    // ── NEW fields bdd-connect-auth-siwe ────────────────────────────
    authResult: undefined,
    verifierMessage: undefined,
    verifierSignature: undefined,
    verifierNonce: undefined,
    verifierChainId: undefined,
    nonceGenerated: undefined,
    nonceConsumedValue: null,
    bddAuthHelper: undefined,
    redis: undefined,
  };
}

const _state = createAuthState();

export function getAuthState(): AuthState {
  return _state;
}

export function resetAuthState(): AuthState {
  const fresh = createAuthState();
  for (const k of Object.keys(fresh) as (keyof AuthState)[]) {
    (_state as unknown as Record<string, unknown>)[k] = (
      fresh as unknown as Record<string, unknown>
    )[k];
  }
  return _state;
}
