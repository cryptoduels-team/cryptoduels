/**
 * Given steps — estado inicial para BDD de auth-wallet.
 *
 * Cubre: auth-siwe, auth-sessions, auth-deposit, auth-withdraw, auth-balance.
 * Usa AuthState singleton (bdd-auth-state.ts) y fixtures (bdd-auth-fixtures.ts).
 * Patrones regex para soportar llaves literales y parámetros en texto.
 */

import { Before, Given } from '@cucumber/cucumber';
import { resetAuthState, getAuthState } from '../support/bdd-auth-state.js';
import type { AuthState } from '../support/bdd-auth-state.js';
import { createMockPlayer, createMockJWT, usdcToSatoshis } from '../support/bdd-auth-fixtures.js';
import { bootBDDAuthHelper } from '../../apps/worker/tests/bdd-helpers.js';

// ── P2b-1 vault helper: default player address for auth BDD tests ──────

import { _getGlobalVault } from '../../apps/worker/tests/bdd-helpers.js';

const _PLAYER_ADDR = '0x0000000000000000000000000000000000000001' as `0x${string}`;

// ── Hook de limpieza ────────────────────────────────────────────────

Before(function () {
  const s = resetAuthState();
  s.redisAvailable = true;
  s.sessionActive = false;
  s.jwtToken = undefined;
  s.jwtPayload = undefined;
  s.playerId = undefined;
  s.walletAddress = undefined;
  // Expose redis mock for production-first Then steps (auth-balance, auth-sessions)
  try {
    const helper = bootBDDAuthHelper();
    s.redis = helper.redis as unknown as typeof s.redis;
  } catch {
    /* redis not available — Then steps fall back to auth state */
  }
});

function auth(this: unknown): AuthState {
  return getAuthState();
}

/**
 * Sync auth state balances into vault for BDD tests.
 * Called after any Given step that sets usdcBalance or redisBalance.
 */
function vaultSync(vault: any, playerAddr: `0x${string}`, usdcBalance: number, vaultBalance: number): void {
   if (typeof usdcBalance === 'number') {
      vault.seedUsdcBalance(playerAddr, BigInt(usdcBalance * 1_000_000));
     }
    if (typeof vaultBalance === 'number') {
      const currentVaultBal = vault.getBalance ? Number(vault.getBalance(playerAddr)) / 1_000_000 : undefined;
if (currentVaultBal === undefined || currentVaultBal === 0 || Number.isNaN(currentVaultBal)) {
        vault.seedVaultBalance(playerAddr, BigInt(vaultBalance * 1_000_000));
      }
    }
  }

// ── Given: Auth base ────────────────────────────────────────────────

Given(/^un jugador que no está autenticado$/, function () {
  const s = resetAuthState();
  s.redisAvailable = true;
  s.sessionActive = false;
  s.jwtToken = undefined;
  s.jwtPayload = undefined;
  s.playerId = undefined;
  s.walletAddress = undefined;
});

Given(/^un jugador que no conectó su wallet$/, function () {
  const s = auth();
  s.noConnectedWallet = true;
  s.walletConnected = false;
});

Given(/^un jugador sin sesión activa$/, function () {
  const s = resetAuthState();
  s.redisAvailable = true;
  s.sessionActive = false;
});

Given(/^el jugador conecta su wallet Ronin con tanto-widget$/, function () {
  const s = auth();
  const p = createMockPlayer();
  s.walletAddress = p.walletAddress;
  s.playerId = p.playerId;
  s.walletConnected = true;
  s.sessionActive = false;
});

Given(/^un jugador autenticado con sesión activa desde IP "([^"]+)"$/, function (ip: string) {
  const s = auth();
  const p = createMockPlayer();
  s.playerId = p.playerId;
  s.walletAddress = p.walletAddress;
  s.sessionActive = true;
  s.ip = ip;
  s.jwtToken = createMockJWT();
});

Given(/^un jugador "([^"]+)" con sesión activa desde IP "([^"]+)"$/, function (playerId: string, ip: string) {
  const s = auth();
  s.playerId = playerId;
  s.walletAddress = createMockPlayer(playerId).walletAddress;
  s.sessionActive = true;
  s.ip = ip;
  s.sessionKey = `session:${playerId}`;
  s.jwtToken = createMockJWT(playerId);
});

Given(/^un jugador "([^"]+)" autenticado$/, function (playerId: string) {
  const s = auth();
  s.playerId = playerId;
  s.walletAddress = createMockPlayer(playerId).walletAddress;
  s.sessionActive = true;
  s.jwtToken = createMockJWT(playerId);
  s.jwtPayload = { playerId, walletAddress: s.walletAddress };
});

Given(/^un jugador "([^"]+)" autenticado con JWT v2$/, function (playerId: string) {
  const s = auth();
  s.playerId = playerId;
  s.walletAddress = createMockPlayer(playerId).walletAddress;
  s.sessionActive = true;
  s.jwtToken = createMockJWT(playerId);
  s.sessionKey = `session:${playerId}`;
  s.sessionTtl = 15;
  s.jwtPayload = { playerId, walletAddress: s.walletAddress };
  s.eventsFired.push({ event: 'session', action: 'created' });
});

Given(/^un jugador autenticado con nonce "([^"]+)" consumido hace (\d+) minutos$/, function (nonce: string, _minutes: string) {
  const s = auth();
  const p = createMockPlayer();
  s.playerId = p.playerId;
  s.walletAddress = p.walletAddress;
  s.walletConnected = true;
  s.sessionActive = true;
  s.nonce = nonce;
  s.nonceConsumed = true;
  s.jwtToken = createMockJWT();
});

Given(/^un jugador con sesión activa TTL (\d+) min restantes$/, function (ttl: string) {
  const s = auth();
  const p = createMockPlayer();
  s.playerId = p.playerId;
  s.sessionActive = true;
  s.sessionKey = `session:${p.playerId}`;
  s.sessionTtl = parseInt(ttl, 10);
  s.jwtToken = createMockJWT();
});

Given(/^un jugador "([^"]+)" con última actividad hace (\d+) min$/, function (playerId: string, minutes: string) {
  const s = auth();
  s.playerId = playerId;
  s.sessionActive = true;
  s.sessionLastActivityMinutes = parseInt(minutes, 10);
  s.sessionKey = `session:${playerId}`;
  s.jwtToken = createMockJWT(playerId);
});

Given(/^un jugador con sesión activa "([^"]+)" en Redis$/, function (sessionKey: string) {
  const s = auth();
  const p = createMockPlayer();
  s.playerId = p.playerId;
  s.sessionActive = true;
  s.sessionKey = sessionKey;
  s.jwtToken = createMockJWT();
});

Given(/^un jugador "([^"]+)" con conexiones WS desde browser, mobile, y desktop$/, function (playerId: string) {
  const s = auth();
  s.playerId = playerId;
  s.sessionActive = true;
  s.multiConnectionCount = 3;
  s.sessionKey = `session:${playerId}`;
  s.jwtToken = createMockJWT(playerId);
});

Given(/^el motor de Redis está inaccesible$/, function () {
  const s = auth();
  s.redisDown = true;
  s.redisAvailable = false;
});

Given(/^un JWT válido emitido "([^"]+)" con jti "([^"]+)"$/, function (sessionKey: string, jti: string) {
  const s = auth();
  const p = createMockPlayer();
  s.playerId = p.playerId;
  s.sessionKey = sessionKey;
  s.sessionJti = jti;
  s.jwtToken = createMockJWT();
  s.jwtPayload = { playerId: p.playerId, jti };
  s.sessionActive = true;
});

Given(/^el mismo JWT se usa en (\d+) conexiones WS diferentes simultáneamente$/, function (count: string) {
  const s = auth();
  s.multiConnectionCount = parseInt(count, 10);
  s.sessionActive = true;
});

// ── Given: SIWE ─────────────────────────────────────────────────────

Given(/^el worker envía un mensaje SIWE con nonce UUID-([a-f0-9]+)$/, function (nonceId: string) {
  const s = auth();
  const helper = s.bddAuthHelper;
  if (helper) {
    // Auth-siwe: use the pre-generated nonce (Before hook already bootstrapped helper)
    s.nonce = s.nonceGenerated ?? `UUID-${nonceId}`;
  } else {
    // Fallback for non-auth-siwe scenarios
    s.nonce = `UUID-${nonceId}`;
  }
  s.redisAvailable = true;
});

Given(/^un jugador autenticado y el worker envía mensaje SIWE con deadline hace 2 horas$/, function () {
  const s = auth();
  const p = createMockPlayer();
  s.playerId = p.playerId;
  s.walletAddress = p.walletAddress;
  s.walletConnected = true;
  s.siweExpired = true;
  s.nonce = 'nonce-expired-2h';
});

Given(/^el worker generó nonce "([^"]+)" en Redis con TTL 300s$/, async function (nonce: string) {
  const s = auth();
  const helper = s.bddAuthHelper;
  if (helper) {
    // Use the pre-generated nonce from the Before hook (auth-siwe scenarios)
    const realNonce = s.nonceGenerated ?? nonce;
    s.verifierNonce = realNonce;
    s.nonceGenerated = realNonce;
  } else {
    // Fallback for non-auth-siwe scenarios
    s.nonce = nonce;
  }
  s.nonceConsumed = false;
  s.nonceExpired = false;
  s.redisAvailable = true;
});

Given(/^un trabajador envía nonce "([^"]+)" con TTL expirado$/, function (nonce: string) {
  const s = auth();
  s.nonce = nonce;
  s.nonceExpired = true;
});

Given(/^un jugador que usa Waypoint \(keyless\) en lugar de MetaMask$/, function () {
  const s = auth();
  s.waypoint = true;
  s.walletConnected = true;
  s.walletAddress = '0xabc...def';
});

Given(/^el jugador inicia sesión con email a través del flujo Waypoint Headless$/, function () {
  const s = auth();
  s.waypointEmail = true;
});

Given(/^un jugador autenticado con Waypoint JWT$/, function () {
  const s = auth();
  const p = createMockPlayer();
  s.playerId = p.playerId;
  s.walletAddress = p.walletAddress;
  s.waypoint = true;
  s.sessionActive = true;
  s.jwtToken = createMockJWT();
});

Given(/^el JWT expiró hace (\d+) min$/, function (_min: string) {
  const s = auth();
  s.jwtExpired = true;
});

Given(/^una key de JWKS fue invalidada hace 30 días \(debería rotar cada 6 sem\)$/, function () {
  const s = auth();
  s.keyRevoked = true;
});

Given(/^un jugador cuya wallet es un contrato \(ProxyERC20 con EIP-1271\)$/, function () {
  const s = auth();
  s.walletConnected = true;
  s.walletAddress = '0xcontract...eip1271';
});

Given(/^el jugador firma el mensaje SIWE con su clave privada del contrato$/, function () {
  const s = auth();
  s.siweSigned = true;
});

Given(/^un jugador conecta su wallet en red Ethereum Mainnet$/, function () {
  const s = auth();
  s.walletConnected = true;
  s.walletChain = 'Ethereum Mainnet';
  s.chainMismatch = true;
});

Given(/^un jugador tiene 2 cuentas en su wallet: account 0 y account 1$/, function () {
  const s = auth();
  s.account0 = '0x333...444';
  s.account1 = '0x111...222';
  s.walletConnected = true;
});

// ── Given: Deposit ──────────────────────────────────────────────────

Given(/^un jugador "([^"]+)" autenticado con saldo = (\d+) USDC$/, function (playerId: string, amount: string) {
  const amountNum = parseInt(amount, 10);
  const s = auth();
  s.playerId = playerId;
  s.sessionActive = true;
  s.jwtToken = createMockJWT(playerId);
  s.usdcBalance = amountNum;
  // Sync to vault so deposit step works (vault.seedUsdcBalance + seedVaultBalance)
  const vw = (this as any)?.state?.worker?.vault as any;
  if (vw && s.walletAddress) {
    vaultSync(vw, s.walletAddress as `0x${string}`, amountNum, amountNum);
  }
});

Given(/^el jugador aprobó vault "([^"]+)" para (\d+) USDC previa transacción approve$/, function (vaultAddress: string, amount: string) {
  const s = auth();
  s.vaultAddress = vaultAddress;
  s.vaultAllowance = parseInt(amount, 10);
});

Given(/^un jugador "([^"]+)" con USDC balance en wallet = (\d+) USDC$/, function (playerId: string, amount: string) {
  const amountNum = parseInt(amount, 10);
  const s = auth();
  s.playerId = playerId;
  s.usdcBalance = amountNum;
  // Sync to vault so deposit step works
  const vw = (this as any)?.state?.worker?.vault as any;
  if (vw) vaultSync(vw, '0x0000000000000000000000000000000000000001' as `0x${string}`, amountNum, 0);
});

Given(/^un jugador "([^"]+)" autenticado con USDC balance = (\d+)$/, function (playerId: string, amount: string) {
  const amountNum = parseInt(amount, 10);
  const s = auth();
  s.playerId = playerId;
  s.sessionActive = true;
  s.usdcBalance = amountNum;
  // Sync to vault so deposit step works
  const vw = (this as any)?.state?.worker?.vault as any;
  if (vw && s.walletAddress) {
    vaultSync(vw, s.walletAddress as `0x${string}`, amountNum, amountNum);
  }
});

Given(/^un jugador con (\d+) USDC \(BigInt\)$/, function (amount: string) {
  const s = auth();
  // Guard against values exceeding Number.MAX_SAFE_INTEGER → loss of precision
  const n = Number(amount);
  s.usdcBalance = n > 0 && Number.isSafeInteger(n) ? n : 0;
});

Given(/^un jugador "([^"]+)" sin approval previa a vault$/, function (playerId: string) {
  const s = auth();
  s.playerId = playerId;
  s.vaultAllowance = 0;
});

Given(/^el jugador quiere depositar exactamente ([\d.]+) USDC$/, function (amount: string) {
  const s = auth();
  s.depositAmount = Number(amount);
  s.depositSatoshis = usdcToSatoshis(amount);
});

Given(/^un jugador con approval previa = (\d+) USDC del vault$/, function (amount: string) {
  const s = auth();
  s.vaultAllowance = parseInt(amount, 10);
});

Given(/^depositó (\d+) USDC correctamente$/, function (amount: string) {
  const s = auth();
  s.depositAmount = parseInt(amount, 10);
  s.depositSatoshis = usdcToSatoshis(amount);
  s.txConfirmed = true;
});

Given(/^un usuario tiene USDC en Ethereum Mainnet \(no Ronin\)$/, function () {
  const s = auth();
  s.usdcBalance = 100;
  s.walletChain = 'Ethereum Mainnet';
});

Given(/^USDC bridged CCIP está en "([^"]+)" en Ronin$/, function (address: string) {
  const s = auth();
  s.vaultAddress = address;
});

Given(/^un jugador "([^"]+)" con balance = (\d+) USDC en Redis$/, function (playerId: string, amount: string) {
  const s = auth();
  s.playerId = playerId;
  s.redisBalance = parseInt(amount, 10);
  s.redisBalanceKey = `balance:${playerId}`;
});

Given(/^un jugador "([^"]+)" con balance = ([\d.]+) USDC \((\d+) satoshis\)$/, function (playerId: string, _usdc: string, satoshis: string) {
  const s = auth();
  s.playerId = playerId;
  s.redisBalance = parseInt(satoshis, 10);
  s.microDepositSatoshis = parseInt(satoshis, 10);
});

// ── Given: Withdraw ─────────────────────────────────────────────────

Given(/^un jugador "([^"]+)" con saldo = ([\d.]+) USDC$/, function (playerId: string, amount: string) {
  const amountNum = parseFloat(amount);
  const s = auth();
  s.playerId = playerId;
  s.redisBalance = amountNum;
  s.availableBalance = amountNum;
  const vw = (this as any)?.state?.worker?.vault as any;
  if (vw) vaultSync(vw, '0x0000000000000000000000000000000000000001' as `0x${string}`, amountNum, amountNum);
  // Also set auth usdcBalance for auth-then "exterior balance" checks
  s.usdcBalance = amountNum;
});

Given(/^un jugador "([^"]+)" con saldo = ([\d.]+) USDC \(([\d_]+)\)$/, function (playerId: string, usdc: string, satoshis: string) {
  const usdcNum = parseFloat(usdc);
  const s = auth();
  s.playerId = playerId;
  s.redisBalance = usdcNum;
  s.availableBalance = usdcNum;
  s.withdrawSatoshis = BigInt(satoshis.replace(/_/g, ''));
  // Sync to vault
  const vw = (this as any)?.state?.worker?.vault as any;
  if (vw) vaultSync(vw, '0x0000000000000000000000000000000000000001' as `0x${string}`, usdcNum, usdcNum);
});

Given(/^el jugador intentó retirar (\d+) USDC pero el tx no confirmó \(timeout\)$/, function (amount: string) {
  const s = auth();
  s.withdrawAmount = parseInt(amount, 10);
  s.vaultWithdrawPending = true;
});

Given(/^el jugador tiene un duelo activo \(inDuel = true, escrowed (\d+) USDC\)$/, function (escrow: string) {
  const s = auth();
  s.hasActiveDuel = true;
  s.escrowedAmount = parseInt(escrow, 10);
});

Given(/^el jugador "([^"]+)" envió tx de withdrawal (\d+) USDC confirmada en bloque #(\d+)$/, function (playerId: string, amount: string, block: string) {
  const s = auth();
  s.playerId = playerId;
  s.withdrawAmount = parseInt(amount, 10);
  s.txConfirmed = true;
  s.blockNumber = parseInt(block, 10);
});

Given(/^el jugador "([^"]+)" envió tx withdraw (\d+) USDC que resultó en revert on-chain$/, function (playerId: string, amount: string) {
  const s = auth();
  s.playerId = playerId;
  s.withdrawAmount = parseInt(amount, 10);
  s.txReverted = true;
  s.lastRevertError = 'tx-reverted';
});

Given(/^el vault tiene minimum withdraw = (\d+) USDC on-chain$/, function (min: string) {
  const s = auth();
  s.vaultMinWithdraw = parseInt(min, 10);
});

// ── Given: Balance ──────────────────────────────────────────────────

Given(/^la caché Redis almacena \{ key: "([^"]+)", value: ([\d_]+)n \}$/, function (key: string, value: string) {
  const s = auth();
  s.redisBalanceKey = key;
  s.redisBalance = parseInt(value.replace(/_/g, ''), 10) / 1_000_000;
  s.balanceSource = 'cache';
});

Given(/^la caché está stale \(> 30s\)$/, function () {
  const s = auth();
  s.cacheStale = true;
});

Given(/^Redis tiene balance player-42 = "([\d ]+)"$/, function (value: string) {
  const s = auth();
  s.redisBalance = parseInt(value.replace(/ /g, ''), 10);
  s.redisBalanceKey = 'balance:player-42';
  s.balanceSource = 'cache';
});

Given(/^on-chain Vault tiene balanceOf\(player-42\) = "([\d ]+)" \(difference = ([\d.]+) USDC\)$/, function (value: string, diff: string) {
  const s = auth();
  s.onChainBalance = parseInt(value.replace(/ /g, ''), 10);
  s.balanceDiscrepancy = `+${diff}`;
  s.balanceSource = 'on-chain';
  // Seed vault balance so detect-discrepancy When step works (production-first)
  const vault = _getGlobalVault();
  if (vault) {
    const sat = BigInt(s.onChainBalance);
    vault.seedVaultBalance(_PLAYER_ADDR, sat);
  }
});

Given(/^un cliente sin conexión WS autenticada \(sin SIWE\)$/, function () {
  const s = resetAuthState();
  s.sessionActive = false;
  s.noConnectedWallet = true;
});

Given(/^un jugador "([^"]+)" con balance total = (\d+) USDC$/, function (playerId: string, amount: string) {
  const s = auth();
  s.playerId = playerId;
  s.availableBalance = parseInt(amount, 10);
  s.escrowedAmount = 0;
});

Given(/^tiene (\d+) ESCROW \(duelo activo\): ([\d.]+) USDC cada uno \((\d+) USDC en escrow\)$/, function (count: string, _per: string, total: string) {
  const s = auth();
  s.escrowedAmount = parseInt(total, 10);
  s.hasActiveDuel = true;
  s.multiConnectionCount = parseInt(count, 10);
});

Given(/^un jugador "([^"]+)" con escrow de (\d+) USDC en duelo ([A-Z0-9-]+)$/, function (playerId: string, amount: string, duelId: string) {
  const s = auth();
  s.playerId = playerId;
  s.escrowedAmount = parseInt(amount, 10);
  s.duelId = duelId;
  s.hasActiveDuel = true;
});

Given(/^el jugador canceló el duelo exitosamente$/, function () {
  const s = auth();
  s.hasActiveDuel = false;
});

Given(/^un jugador "([^"]+)" envía deposit (\d+) USDC con status "([^"]+)"$/, function (playerId: string, amount: string, status: string) {
  const s = auth();
  s.playerId = playerId;
  s.depositStatus = status;
  s.depositAmount = parseInt(amount, 10);
  s.pendingBalance = parseInt(amount, 10);
});
