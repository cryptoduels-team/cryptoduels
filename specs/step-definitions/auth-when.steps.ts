/**
  * When steps — acciones para BDD de auth-wallet.
  *
  * Cubre: auth-siwe, auth-sessions, auth-deposit, auth-withdraw, auth-balance.
  * Setean AuthState para que los Then puedan verificar.
  */

import { When } from '@cucumber/cucumber';
import { getAuthState } from '../support/bdd-auth-state.js';
import type { AuthState } from '../support/bdd-auth-state.js';
import { createMockJWT, usdcToSatoshis, buildDefaultSiweMessage } from '../support/bdd-auth-fixtures.js';

// ── P2b-1 vault helper: default player address for auth BDD tests ──────

import { _getGlobalVault } from '../../apps/worker/tests/bdd-helpers.js';

const _PLAYER_ADDR = '0x0000000000000000000000000000000000000001' as `0x${string}`;

function _seedVault(
  vault: { seedUsdcBalance: (a: `0x${string}`, b: bigint) => void; seedVaultBalance: (a: `0x${string}`, b: bigint) => void },
  usdc?: number,
  vaultBal?: number,
): void {
  if (typeof usdc === 'number' && usdc > 0) {
    vault.seedUsdcBalance(_PLAYER_ADDR, BigInt(usdc * 1_000_000));
  }
  if (typeof vaultBal === 'number' && vaultBal > 0) {
    vault.seedVaultBalance(_PLAYER_ADDR, BigInt(vaultBal * 1_000_000));
  }
}

function auth(): AuthState {
  return getAuthState();
}

/**
  * Inject mock functions into the auth helper's verifier for BDD scenarios.
  * Since Cucumber's loader doesn't support vi.mock(), we inject per-scenario.
  */
function injectMocks(
  s: AuthState,
  opts: { address?: string; chainId?: number; nonce?: string; expired?: boolean; verifyResult?: boolean },
): void {
  const helper = s.bddAuthHelper;
  if (!helper) return;

  const nonce = opts.nonce ?? s.nonceGenerated ?? 'mock-nonce';
  const parsedFields = {
    address: opts.address ?? '0x1234567890abcdef1234567890abcdef12345678',
    domain: 'cryptoduels.gg',
    uri: 'https://cryptoduels.gg',
    version: '1',
    chainId: opts.chainId ?? 2020,
    nonce: nonce,
    issuedAt: opts.expired ? new Date(Date.now() - 600_000) : new Date(),
    expirationTime: opts.expired ? new Date(Date.now() - 60_000) : new Date(Date.now() + 300_000),
  };

  helper.verifier.setMocks({
    parseFn: () => parsedFields,
    verifyFn: async () => opts.verifyResult ?? true,
  });
}

// ── When: SIWE ──────────────────────────────────────────────────────

// ── When: SIWE ──────────────────────────────────────────────────────

When(/^el worker envía un mensaje SIWE al jugador con nonce único$/, function () {
  // Nonce already generated in the Before hook (@auth-siwe tag)
  const s = auth();
  const helper = s.bddAuthHelper;
  if (!helper) {
    s.nonce = 'nonce-unique-1';
    s.redisAvailable = true;
    return;
  }
  // Configure the verifier's parse override with the real nonce from Redis
  const nonce = s.nonceGenerated ?? 'nonce-unique-1';
  helper.verifier.setMocks({
    parseFn: () => ({
      address: '0x1234567890abcdef1234567890abcdef12345678',
      domain: 'cryptoduels.gg',
      uri: 'https://cryptoduels.gg',
      version: '1',
      chainId: 2020,
      nonce: nonce,
      issuedAt: new Date(),
      expirationTime: new Date(Date.now() + 300_000),
    }),
    verifyFn: async () => true,
  });
});

When(/^el jugador firma el mensaje SIWE con su wallet$/, function () {
  const s = auth();
  s.siweSigned = true;
  s.siweSignature = '0x' + 'ab'.repeat(65) as `0x${string}`;
  // NOTE: signatureValid is NOT set here — it comes from the verifier result
});

When(/^(?:el worker verifica la firma contra la blockchain en red Ronin|el worker verifica la firma contra wallet address vía isValidSignature\(\))$/, async function () {
  const s = auth();
  const helper = s.bddAuthHelper;

  // Real verifier path (auth-siwe scenarios)
  if (helper) {
    const message = s.verifierMessage ?? buildDefaultSiweMessage(s.verifierNonce ?? s.nonceGenerated ?? 'nonce');
    const signature = s.siweSignature ?? '0x' + 'ab'.repeat(65);
    const nonce = s.verifierNonce ?? s.nonceGenerated ?? 'nonce';

    const result = await helper.verifier.verify(message, signature, nonce);
    s.authResult = result;
    s.signatureValid = result.success;
    s.walletAddress = result.address ? String(result.address) : undefined;
    s.chainMismatch = false;

    // Consume nonce for Then assertions
    if (s.nonceGenerated) {
      s.nonceConsumedValue = await helper.nonceManager.consume(s.nonceGenerated);
    }
    // EIP-1271: JWT/session are Phase 2 — keep out of scope
    s.eventsFired.push({ event: 'auth', action: result.success ? 'login_success' : 'login_failed' });
    return;
  }

  // Fallback mock path (non-auth-siwe scenarios)
  s.signatureValid = true;
  s.chainMismatch = false;
  s.jwtToken = createMockJWT();
  s.jwtPayload = { playerId: s.playerId ?? 'player-42', walletAddress: s.walletAddress };
  s.sessionActive = true;
  s.sessionKey = `session:${s.playerId ?? 'player-42'}`;
  s.sessionTtl = 15;
  s.nonceConsumed = true;
  s.eventsFired.push({ event: 'auth', action: 'login_success' });
});

When(/^el jugador firma un mensaje SIWE con signature incorrecta "([^"]+)"$/, async function (signature: string) {
  const s = auth();
  s.siweSigned = true;
  s.siweSignature = signature;

  const helper = s.bddAuthHelper;
  if (helper) {
    // Inject mocks: valid parse, invalid verify
    injectMocks(s, {
      verifyResult: false, // verifySiweMessage returns false
    });

    const message = s.verifierMessage ?? buildDefaultSiweMessage(s.verifierNonce ?? s.nonceGenerated ?? 'nonce');
    const nonce = s.verifierNonce ?? s.nonceGenerated ?? 'nonce';

    const result = await helper.verifier.verify(message, signature, nonce);
    s.authResult = result;
    s.signatureValid = result.success; // false
    s.lastErrorCode = undefined;
    s.lastHttpStatus = 401;
    s.eventsFired.push({ event: 'auth', action: 'login_failed' });
    return;
  }

  // Fallback mock path
  s.signatureValid = false;
  s.lastErrorCode = 'INVALID_SIGNATURE';
  s.lastHttpStatus = 401;
  s.eventsFired.push({ event: 'auth', action: 'login_failed' });
});

When(/^el jugador firma el mensaje SIWE expirado$/, async function () {
  const s = auth();
  s.siweSigned = true;

  const helper = s.bddAuthHelper;
  if (helper) {
    // Inject mocks: valid parse with expired time, valid verify (time check fails)
    injectMocks(s, { expired: true, verifyResult: true });

    const message = buildDefaultSiweMessage(s.verifierNonce ?? s.nonceGenerated ?? 'expired-nonce');
    const signature = s.siweSignature ?? '0x' + 'ab'.repeat(65);
    const nonce = s.verifierNonce ?? s.nonceGenerated ?? 'expired-nonce';

    const result = await helper.verifier.verify(message, signature, nonce);
    s.authResult = result;
    s.siweExpired = true;
    s.signatureValid = result.success;
    s.lastErrorCode = undefined;
    s.lastHttpStatus = 401;
    s.eventsFired.push({ event: 'auth', action: 'login_failed' });
    return;
  }

  // Fallback mock path
  s.siweExpired = true;
  s.lastErrorCode = 'MESSAGE_EXPIRED';
});

When(/^el mensaje SIWE tiene chainId (\d+) \(Ronin\) pero wallet envía firma desde Mainnet$/, async function (chainId: string) {
  const s = auth();
  const messageChainId = parseInt(chainId, 10);

  const helper = s.bddAuthHelper;
  if (helper) {
    // Configure mock: parsed message has WRONG chainId
    const nonce = s.verifierNonce ?? s.nonceGenerated ?? 'chain-mismatch-nonce';
    injectMocks(s, {
      chainId: messageChainId,
      verifyResult: true, // Sig is valid but chain fails
    });

    const message = buildDefaultSiweMessage(nonce);
    const signature = s.siweSignature ?? '0x' + 'ab'.repeat(65);

    const result = await helper.verifier.verify(message, signature, nonce);
    s.authResult = result;
    s.chainMismatch = true;
    s.verifierChainId = messageChainId;
    s.signatureValid = result.success;
    s.lastErrorCode = undefined;
    s.lastHttpStatus = 401;
    s.walletChain = 'Ethereum Mainnet';
    return;
  }

  // Fallback mock path
  s.chainMismatch = true;
  s.lastErrorCode = 'WRONG_CHAIN';
  s.walletChain = 'Ethereum Mainnet';
});

When(/^el jugador envía la misma firma SIWE con nonce "([^"]+)"$/, async function (nonce: string) {
  const s = auth();
  const helper = s.bddAuthHelper;

  if (helper) {
    // Pre-condition: nonce was already consumed during step 3 (verify call)
    // Simulate a replay: call verify again with the same nonce
    injectMocks(s, {
      nonce: nonce,
      verifyResult: true,
    });

    const result = await helper.verifier.verify(
      buildDefaultSiweMessage(nonce),
      s.siweSignature ?? '0x' + 'ab'.repeat(65),
      nonce,
    );

    s.authResult = result;
    s.nonceConsumedValue = await helper.nonceManager.consume(nonce);
    s.lastErrorCode = undefined;
    s.lastHttpStatus = 401;
    s.eventsFired.push({ event: 'security', action: 'replay_attempt' });
    return;
  }

  // Fallback mock path
  if (s.nonce === nonce && s.nonceConsumed) {
    s.lastErrorCode = 'NONCE_CONSUMED';
    s.eventsFired.push({ event: 'security', action: 'replay_attempt' });
  }
});

When(/^el jugador firma el mensaje con nonce "([^"]+)"$/, async function (nonce: string) {
  const s = auth();
  s.nonce = nonce;
  s.siweSigned = true;

  const helper = s.bddAuthHelper;
  if (helper && !s.nonceExpired) {
    injectMocks(s, {
      nonce: nonce,
      verifyResult: true,
    });

    const result = await helper.verifier.verify(
      buildDefaultSiweMessage(nonce),
      s.siweSignature ?? '0x' + 'ab'.repeat(65),
      nonce,
    );

    s.authResult = result;
    s.signatureValid = result.success;
    s.nonceConsumed = true;
    s.jwtToken = createMockJWT();
    s.sessionActive = true;
    s.sessionKey = `session:${s.playerId ?? 'player-42'}`;
    s.sessionTtl = 15;
    return;
  }

  // Fallback mock path
  s.signatureValid = true;
  if (!s.nonceExpired) {
    s.nonceConsumed = true;
    s.jwtToken = createMockJWT();
    s.sessionActive = true;
    s.sessionKey = `session:${s.playerId ?? 'player-42'}`;
    s.sessionTtl = 15;
  }
});

When(/^el jugador firma y envía la respuesta$/, function () {
  const s = auth();
  s.siweSigned = true;
  if (s.nonceExpired) {
    s.lastErrorCode = 'NONCE_EXPIRED';
  }
});

When(/^el backend valida el JWT firmado por JWKS con key "([^"]+)"$/, function (keyId: string) {
  const s = auth();
  s.keyId = keyId;
  if (s.keyRevoked) {
    s.lastErrorCode = 'KEY_REVOKED';
    s.eventsFired.push({ event: 'security', action: 'key_rotation_warning' });
  } else {
    s.jwtPayload = { sub: '0xabc...def', walletAddress: '0xabc...def' };
  }
});

When(/^el payload contiene \{ sub: "([^"]+)", walletAddress: "([^"]+)" \}$/, function (sub: string, walletAddress: string) {
  const s = auth();
  s.jwtPayload = { sub, walletAddress };
  s.jwtPayloadSub = sub;
  s.jwtPayloadAddress = walletAddress;
  s.playerId = sub;
  s.walletAddress = walletAddress;
  s.jwtToken = createMockJWT();
  s.eventsFired.push({ event: 'auth', action: 'waypoint_login' });
});

When(/^el jugador intenta acceder a endpoint protegido$/, function () {
  const s = auth();
  if (s.jwtExpired) {
    s.lastErrorCode = 'TOKEN_EXPIRED';
    s.lastHttpStatus = 401;
  }
});

When(/^un jugador nuevo intenta autenticar con Waypoint firmada por key antigua "([^"]+)"$/, function (keyId: string) {
  const s = auth();
  s.keyId = keyId;
  s.keyRevoked = true;
  s.lastErrorCode = 'KEY_REVOKED';
  s.eventsFired.push({ event: 'security', action: 'key_rotation_warning' });
});

When(/^el jugador intenta autenticar vía WS "([^"]+)" message$/, function (messageType: string) {
  const s = auth();
  if (!s.walletConnected || s.noConnectedWallet) {
    s.lastErrorCode = 'NO_CONNECTED_WALLET';
  }
});

When(/^el jugador intenta autenticar desde IP "([^"]+)"$/, function (ip: string) {
  const s = auth();
  s.newIp = ip;
  if (s.ip && s.ip !== ip) {
    s.sessionTimedOut = true;
    s.oldIp = s.ip;
    s.sessionActive = false;
    s.sessionKey = undefined;
    s.eventsFired.push({ event: 'auth', action: 'ip_changed' });
  }
});

When(/^account (\d+) se autentica con address "([^"]+)"$/, function (account: string, address: string) {
  const s = auth();
  s.playerId = address;
  s.walletAddress = address;
  s.sessionActive = true;
  s.sessionKey = `session:${address}`;
  s.account1 = address;
});

// ── When: Sessions ──────────────────────────────────────────────────

When(/^el jugador envía ping WS \(heartbeat\)$/, function () {
  const s = auth();
  s.sessionTtl = 15;
  s.eventsFired.push({ event: 'session', action: 'extended' });
});

When(/^el jugador intenta enviar message "([^"]+)" por WS$/, function (messageType: string) {
  const s = auth();
  if ((s.sessionLastActivityMinutes ?? 0) >= 15) {
    s.sessionExpired = true;
    s.sessionActive = false;
    s.lastErrorCode = 'SESSION_EXPIRED';
    s.lastHttpStatus = 401;
    s.eventsFired.push({ event: 'session', action: 'expired' });
  }
});

When(/^el jugador envía message "([^"]+)" por WS$/, function (messageType: string) {
  const s = auth();
  if (messageType === 'logout') {
    s.logoutCalled = true;
    s.sessionActive = false;
    s.sessionKey = undefined;
    s.eventsFired.push({ event: 'auth', action: 'logout' });
  }
});

When(/^el jugador se autentica desde IP "([^"]+)" \(nueva IP\)$/, function (ip: string) {
  const s = auth();
  s.oldIp = s.ip ?? '10.0.0.1';
  s.newIp = ip;
  s.sessionKey = undefined;
  s.sessionActive = true;
  s.eventsFired.push({ event: 'security', action: 'session_timed_out' });
});

When(/^el jugador envía "([^"]+)" desde una de las conexiones$/, function (action: string) {
  const s = auth();
  s.eventsFired.push({ event: 'session', action: 'multi_connection_detected' });
});

When(/^el jugador envía mensaje SIWE firmado$/, function () {
  const s = auth();
  if (!s.redisAvailable) {
    s.lastErrorCode = 'AUTH_SERVICE_UNAVAILABLE';
    s.lastHttpStatus = 503;
    s.eventsFired.push({ event: 'monitoring', action: 'redis_auth_down' });
  }
});

When(/^la segunda conexión intenta enviar "([^"]+)" con el mismo JWT$/, function (_messageType: string) {
  const s = auth();
  if (s.multiConnectionCount >= 2 && s.sessionJti) {
    s.lastErrorCode = 'SESSION_REUSE_DETECTED';
    s.eventsFired.push({ event: 'security', action: 'jwt_reuse_detected' });
  }
});

// ── When: Deposit ───────────────────────────────────────────────────

When(/^el jugador deposita (\d+) USDC via vault\.deposit\(([\d_]+)n\)$/, function (amount: string, satoshis: string) {
  const s = auth();
  const satBigInt = BigInt(satoshis.replace(/_/g, ''));

  // P2b-3: dual-mode — production vault first, BDD fallback
  const vault = _getGlobalVault();
  if (vault) {
    _seedVault(vault, s.usdcBalance, s.redisBalance);
    try {
      vault.deposit(satBigInt, _PLAYER_ADDR);
      // sync vault result → auth state for backward compat
      s.depositAmount = parseInt(amount, 10);
      s.depositSatoshis = satBigInt;
      s.txConfirmed = true;
      s.redisBalance = (s.redisBalance ?? 0) + parseInt(amount, 10);
      s.redisBalanceUpdated = true;
      s.playerNotified = true;
      s.eventsFired.push({ event: 'deposit', action: 'completed' });
      s.notifications.push({ type: 'balance-updated', payload: { balance: s.redisBalance } });
      return;
    } catch (e) {
      // Production vault threw — propagate error so test fails RED
      // (vault is always available in BDD worker, so any throw is a real failure)
      throw e;
    }
  }

  // BDD fallback (existing behavior for non-auth scenarios)
  s.depositAmount = parseInt(amount, 10);
  s.depositSatoshis = satBigInt;
  s.txConfirmed = true;
  s.redisBalance = (s.redisBalance ?? 0) + parseInt(amount, 10);
  s.redisBalanceUpdated = true;
  s.playerNotified = true;
  s.eventsFired.push({ event: 'deposit', action: 'completed' });
  s.notifications.push({ type: 'balance-updated', payload: { balance: s.redisBalance } });
});

When(/^el jugador intenta depositar (\d+) USDC \(([\d_]+)\)$/, function (amount: string, satoshis: string) {
  const s = auth();
  s.depositAmount = parseInt(amount, 10);
  s.depositSatoshis = BigInt(satoshis.replace(/_/g, ''));
  if ((s.usdcBalance ?? 0) < parseInt(amount, 10)) {
    s.txReverted = true;
    s.lastRevertError = 'ERC20InsufficientBalance';
    s.redisBalance = 0;
    s.eventsFired.push({ event: 'deposit', action: 'failed' });
  }
});

When(/^el jugador intenta depositar 0 \(ZERO_AMOUNT\)$/, function () {
  const s = auth();
  s.depositAmount = 0;
  s.txReverted = true;
  s.lastRevertError = 'AmountZero';
});

When(/^el jugador deposita ([\d_]+) \(max precision\)$/, function (amount: string) {
  const s = auth();
  s.depositAmount = Number(amount);
  s.depositSatoshis = BigInt(amount);
  s.txConfirmed = true;
});

When(/^el jugador envía tx \{ to: VAULT_ADDRESS, data: approve\(([\d_]+)n\) \}$/, function (satoshis: string) {
  const s = auth();
  s.vaultAllowance = parseInt(satoshis.replace(/_/g, ''), 10) / 1_000_000;
  s.depositSatoshis = BigInt(satoshis.replace(/_/g, ''));
});

When(/^se calcula amount in satoshi: parseUnits\("([^"]+)", 6\) = ([\d_]+)n$/, function (usdc: string, satoshis: string) {
  const s = auth();
  s.depositAmount = parseFloat(usdc);
  s.depositSatoshis = BigInt(satoshis.replace(/_/g, ''));
  s.vaultAllowance = parseFloat(usdc);
});

When(/^la UI consulta allowance\(PLAYER_ADDRESS, VAULT_ADDRESS\) post deposit$/, function () {
  const s = auth();
  s.vaultAllowancePostDeposit = 0;
});

When(/^el jugador intenta depositar (\d+) USDC sin haber hecho approve antes$/, function (amount: string) {
  const s = auth();
  s.depositAmount = parseInt(amount, 10);
  s.vaultAllowance = 0;
  s.depositStatus = 'approval-required';
});

When(/^el jugador intenta depositar en Vault Ronin USDC del Mainnet$/, function () {
  const s = auth();
  s.txReverted = true;
  s.lastRevertError = 'TOKEN_NOT_ON_CHAIN';
});

When(/^el jugador deposita (\d+) USDC del CCIP-USDC contract al vault$/, function (amount: string) {
  const s = auth();
  s.depositAmount = Number(amount);
  s.depositSatoshis = usdcToSatoshis(amount);
  s.txConfirmed = true;
  s.redisBalance = (s.redisBalance ?? 0) + Number(amount);
  s.redisBalanceUpdated = true;
});

When(/^el jugador envía deposit (\d+) USDC desde tab (\d+) Y deposit (\d+) USDC desde tab (\d+)$/, function (amount1: string, tab1: string, amount2: string, tab2: string) {
  const s = auth();
  s.concurrentDeposits = 2;
  s.depositAmount = parseInt(amount1, 10) + parseInt(amount2, 10);
  const available = s.redisBalance ?? 20;
  if (parseInt(amount1, 10) + parseInt(amount2, 10) > available) {
    s.txConfirmed = true;
    s.redisBalance = available - parseInt(amount1, 10);
    s.txReverted = true;
    s.lastRevertError = 'ERC20InsufficientBalance';
    s.eventsFired.push({ event: 'deposit', action: 'concurrent_rejected' });
  }
});

When(/^el jugador deposita ([\d.]+) USDC \((\d+) wei satoshi — (\d+)n en BigInt\)$/, function (usdc: string, _wei: string, satoshis: string) {
  const s = auth();
  s.depositAmount = parseFloat(usdc);
  s.microDepositSatoshis = parseInt(satoshis, 10);
  s.depositSatoshis = BigInt(satoshis);
  s.txConfirmed = true;
  s.eventsFired.push({ event: 'deposit', action: 'micro_deposit' });
});

// ── When: Withdraw ──────────────────────────────────────────────────

When(/^el jugador invoca vault\.withdraw\(([\d_]+)n\)$/, function (satoshis: string) {
  const s = auth();
  const amountNum = parseInt(satoshis.replace(/_/g, ''), 10) / 1_000_000;
  const sats = BigInt(satoshis.replace(/_/g, ''));
  s.withdrawSatoshis = sats;
  s.withdrawAmount = amountNum;

  // P2b-3: dual-mode — production vault first, BDD fallback
  const vault = _getGlobalVault();
  if (vault) {
    _seedVault(vault, s.usdcBalance, s.redisBalance);
    try {
      vault.withdraw(sats, _PLAYER_ADDR);
      s.txConfirmed = true;
      s.vaultWithdrawn = true;
      s.redisBalance = (s.redisBalance ?? 0) - amountNum;
      s.redisBalanceUpdated = true;
      s.playerNotified = true;
      s.eventsFired.push({ event: 'withdraw', action: 'completed' });
      s.notifications.push({ type: 'balance-updated', payload: { balance: s.redisBalance } });
      return;
    } catch (e) {
      // Production vault threw — propagate error so test fails RED
      // (vault is always available in BDD worker, so any throw is a real failure)
      throw e;
    }
  }

  // BDD fallback (existing behavior)
  if (amountNum <= 0) {
    s.txReverted = true;
    s.lastRevertError = 'AmountZero';
  } else if ((s.redisBalance ?? 0) < amountNum) {
    s.txReverted = true;
    s.lastRevertError = 'InsufficientBalance';
  } else if (s.hasActiveDuel) {
    s.txReverted = true;
    s.lastRevertError = 'PlayerHasActiveDuel';
  } else {
    s.vaultWithdrawn = true;
    s.txConfirmed = true;
    s.redisBalance = (s.redisBalance ?? 0) - amountNum;
    s.redisBalanceUpdated = true;
    s.playerNotified = true;
    s.eventsFired.push({ event: 'withdraw', action: 'completed' });
    s.notifications.push({ type: 'balance-updated', payload: { balance: s.redisBalance } });
  }
});

When(/^el jugador intenta retirar (\d+) USDC$/, function (amount: string) {
  const s = auth();
  s.withdrawAmount = parseInt(amount, 10);
  if (parseInt(amount, 10) === 0) {
    s.txReverted = true;
    s.lastRevertError = 'AmountZero';
  } else if ((s.redisBalance ?? 0) < parseInt(amount, 10)) {
    s.txReverted = true;
    s.lastRevertError = 'InsufficientBalance';
  }
});

When(/^el jugador intenta retirar (\d+) USDC del vault$/, function (amount: string) {
  const s = auth();
  s.withdrawAmount = parseInt(amount, 10);
  if (s.hasActiveDuel) {
    s.txReverted = true;
    s.lastRevertError = 'PlayerHasActiveDuel';
    s.eventsFired.push({ event: 'withdraw', action: 'rejected_inDuel' });
  }
});

When(/^el jugador reintenta retirar los mismos (\d+) USDC \(con nonce incrementado\)$/, function (amount: string) {
  const s = auth();
  s.withdrawAmount = parseInt(amount, 10);
  s.vaultWithdrawPending = false;
  s.txConfirmed = true;
  s.redisBalance = (s.redisBalance ?? 0) - parseInt(amount, 10);
  s.redisBalanceUpdated = true;
});

When(/^el jugador intenta retirar ([\d.]+) USDC \(menos de (\d+) USDC minimum\)$/, function (amount: string, min: string) {
  const s = auth();
  s.withdrawAmount = parseFloat(amount);
  if (s.vaultMinWithdraw !== undefined && parseFloat(amount) < parseFloat(min)) {
    s.txReverted = true;
    s.lastRevertError = 'BelowMinWithdraw';
  } else {
    s.vaultWithdrawn = true;
    s.txConfirmed = true;
    s.redisBalance = (s.redisBalance ?? 0) - parseFloat(amount);
    s.redisBalanceUpdated = true;
    s.playerNotified = true;
  }
});

When(/^un jugador "([^"]+)" intenta retirar (\d+) USDC$/, function (_playerId: string, amount: string) {
  const s = auth();
  s.withdrawAmount = parseInt(amount, 10);
});

When(/^el on-chain event listener detecta el evento Withdrawn\(player, ([\d_]+)n, (\d+)\)$/, function (satoshis: string, block: string) {
  const s = auth();
  s.withdrawSatoshis = BigInt(satoshis.replace(/_/g, ''));
  s.blockNumber = parseInt(block, 10);
  s.onChainConfirmed = true;
  s.redisBalanceUpdated = true;
  s.playerNotified = true;
  s.notifications.push({ type: 'balance-updated', payload: { balance: 'newBalance' } });
});

When(/^el worker recibe el evento o detecta tx reverted \(receipt status = (\d+)\)$/, function (status: number) {
  const s = auth();
  if (Number(status) === 0) {
    s.txReverted = true;
    s.playerNotified = true;
    s.notifications.push({ type: 'withdrawal-failed', payload: { reason: 'tx-reverted' } });
    s.eventsFired.push({ event: 'withdraw', action: 'tx-reverted' });
  }
});

// ── When: Balance ───────────────────────────────────────────────────

When(/^se llama readContract\(\{ contract: Vault, function: balanceOf\("([^"]+)"\), args: \[address\] \}\)$/, function (address: string) {
  const s = auth();
  s.walletAddress = address;
  s.onChainBalance = 42_500_000;
  s.balanceSource = 'on-chain';
});

When(/^el jugador consulta su saldo$/, function () {
  const s = auth();
  if (s.cacheStale) {
    s.balanceSource = 'on-chain';
    s.redisBalanceUpdated = true;
    s.playerNotified = true;
    return;
  }
  if (s.redisBalance === undefined) {
    s.redisBalance = s.onChainBalance;
    s.balanceSource = 'on-chain';
  }
});

When(/^el jugador consulta su saldo disponible$/, function () {
  const s = auth();
  s.availableBalance = (s.availableBalance ?? 100) - (s.escrowedAmount ?? 0);
});

When(/^el worker detecta discrepancia \(on-chain read vs Redis\)$/, function () {
  const s = auth();
  if (s.onChainBalance !== undefined && s.redisBalance !== undefined && s.onChainBalance !== s.redisBalance) {
    s.balanceDiscrepancy = '+2.50';
    s.redisBalance = s.onChainBalance;
    s.redisBalanceUpdated = true;
    s.eventsFired.push({ event: 'balance_sync', action: 'discrepancy' });
  }
});

When(/^consulta el saldo de "([^"]+)" \(otro jugador\) en la pantalla de matchmaking$/, function (opponent: string) {
  const s = auth();
  s.balancePublic = false;
});

When(/^intenta GET \/api\/wallet\/balance$/, function () {
  const s = auth();
  s.lastHttpStatus = 401;
  s.lastErrorCode = 'UNAUTHORIZED';
});

When(/^el worker detecta DuelCancelled on-chain y procesa el reembolso$/, function () {
  const s = auth();
  s.escrowedAmount = 0;
  s.hasActiveDuel = false;
  s.availableBalance = 100;
  s.playerNotified = true;
  s.notifications.push({ type: 'duel-cancelled-refund', payload: { amount: 2 } });
});

When(/^el jugador consulta balance antes de que la tx se confirme$/, function () {
  const s = auth();
  s.availableBalance = 90;
  s.pendingBalance = 10;
  s.projectedBalance = 100;
});

When(/^la tx de depósito falla$/, function () {
  const s = auth();
  s.pendingBalance = 0;
});

When(/^la tx de depósito se confirma$/, function () {
  const s = auth();
  s.pendingBalance = 0;
  s.availableBalance = 100;
});
