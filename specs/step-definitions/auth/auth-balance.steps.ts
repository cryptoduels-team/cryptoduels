/**
 * Auth Balance — step definitions for balance query scenarios.
 *
 * Covers: on-chain reads, Redis cache, stale cache, sync,
 * public/private visibility, auth requirements, escrow, pending.
 */

import { Given, Then, When } from '@cucumber/cucumber';

Given(/un jugador "[^"]+" autenticado$/, () => {
  /** authenticated player state */
});

Given(/un cliente sin conexión WS autenticada \(sin SIWE\)$/, () => {
  /** no auth state */
});

Given(/la caché Redis almacena \{ key: "[^"]+", value: [\d_]+n \}$/, () => {
  /** Redis cache setup */
});

Given(/la caché está stale \(> 30s\)$/, () => {
  /** cache staleness */
});

Given(/Redis tiene balance player-42 = "\d+"$/, () => {
  /** Redis balance setup */
});

Given(/on-chain Vault tiene balanceOf\(player-42\) = "\d+" \(difference = [\d.]+ USDC\)$/, () => {
  /** on-chain discrepancy */
});

Given(/un jugador "[^"]+" con balance total = \d+ USDC$/, () => {
  /** escrow setup */
});

Given(/tiene \d+ ESCROW \(duelo activo\): [\d.]+ USDC cada uno \(\d+ USDC en escrow\)$/, () => {
  /** escrow quantity */
});

Given(/un jugador "[^"]+" con escrow de [\d.]+ USDC en duelo [A-Z\d-]+$/, () => {
  /** escrow refund setup */
});

Given(/un jugador "[^"]+" envía deposit [\d.]+ USDC con status "[\w]+"$/, () => {
  /** pending deposit setup */
});

When(/se llama readContract\({[^}]+}\)$/, () => {
  /** on-chain read */
});

When(/el jugador consulta su saldo$/, () => {
  /** balance query */
});

When(/el worker detecta discrepancia \(on-chain read vs Redis\)$/, () => {
  /** sync detection */
});

When(/consulta el saldo de "[^"]+" \(otro jugador\) en la pantalla de matchmaking$/, () => {
  /** other player query */
});

When(/intenta GET \/api\/wallet\/balance$/, () => {
  /** unauthenticated request */
});

When(/el jugador consulta su saldo disponible$/, () => {
  /** available balance query */
});

When(/el jugador consulta balance antes de que la tx se confirme$/, () => {
  /** pending tx balance query */
});

When(/el worker detecta DuelCancelled on-chain y procesa el reembolso$/, () => {
  /** refund processing */
});

Then(/la lectura on-chain devuelve el saldo exacto del jugador \(como BigInt \/ string\)$/, () => {
  /** on-chain read was called */
});

Then(/el worker lo convierte a formato humano: formatUnits\(balance, 6\) = "[^"]+"$/, () => {
  /** formatUnits conversion */
});

Then(/se muestra en la UI "[^"]+"$/, () => {
  /** UI display assertion */
});

Then(/el worker devuelve balance de Redis: \{ balance: [\d.]+, source: "[^"]+" \}$/, () => {
  /** cache balance returned */
});

Then(/si la caché está stale \(> 30s\), se refresca on-chain en background$/, () => {
  /** stale cache refresher */
});

Then(/se notifica cuando la caché se actualiza$/, () => {
  /** cache update notification */
});

Then(/el worker actualiza Redis a la valor on-chain correcto de "\d+"$/, () => {
  /** Redis sync after on-chain read */
});

Then(/emite \{ type: "[^"]+", balance: [\d.]+, source: "[^"]+" \}$/, () => {
  /** sync event emission */
});

Then(/un evento de alerta \{ event: "[^"]+", discrepancy: "[^"]+", playerId \}$/, () => {
  /** alert event emission */
});

Then(/se muestra el balance solo si el otro jugador lo hizo público explícitamente$/, () => {
  /** public/private visibility */
});

Then(/si no es público, se muestra "-" o "No revelado"$/, () => {
  /** non-public display */
});

Then(/el servidor rechaza con 401 \{ errorCode: "[^"]+" \}$/, () => {
  /** auth rejection */
});

Then(/no revela ningún balance \(ni el de ningún jugador\)$/, () => {
  /** balance leak prevention */
});

Then(/el worker devuelve \{ available: \d+, escrowed: \d+, total: \d+ \}$/, () => {
  /** balance breakdown */
});

Then(/no puede retirar los \d+ USDC en escrow mientras el duelo esté activo$/, () => {
  /** escrow locked during duel */
});

Then(/el escrow de [\d.]+ USDC se libera de vuelta al balance "[^"]*"$/, () => {
  /** escrow refund */
});

Then(/se actualiza \{ available: \d+, escrowed: \d+, total: \d+ \}$/, () => {
  /** post-refund balance update */
});

Then(/se notifica \{ type: "[^"]+", amount: \d+ \} por WS$/, () => {
  /** WS notification */
});

Then(/el worker devuelve \{ available: \d+, pending: \d+, projected: \d+ \}$/, () => {
  /** pending balance query */
});

Then(/la tx de depósito fal/, () => {
  /** tx failure */
});

Then(
  /si la tx falla, se elimina el pending y se muestra \{ available: \d+, pending: \d+ \}$/,
  () => {
    /** pending removal on tx failure */
  },
);

Then(/la tx de depósito se confirma$/, () => {
  /** tx confirmation */
});

Then(/si la tx se confirma, se actualiza a \{ available: \d+, pending: \d+ \}$/, () => {
  /** pending to available update */
});

Given(/un jugador "[^"]+" autenticado con saldo = [\d.]+ USDC$/, () => {
  /** auth-deposit: authenticated player with balance */
});

Then(/el saldo permanece en [\d.]+ USDC \(sin cambios\)$/, () => {
  /** auth-withdraw: balance unchanged */
});

When(/el jugador canceló el duelo exitosamente$/, () => {
  /** auth-balance: duel cancelled */
});
