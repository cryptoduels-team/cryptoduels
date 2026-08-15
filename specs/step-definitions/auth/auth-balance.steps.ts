/**
 * Auth Balance — step definitions for balance query scenarios.
 *
 * Covers: on-chain reads, Redis cache, stale cache, sync,
 * public/private visibility, auth requirements, escrow, pending.
 */

import { Given, When, Then } from '@cucumber/cucumber';

Given(/un jugador "[^"]+" autenticado$/, function() {
  /** authenticated player state */
});

Given(/un cliente sin conexión WS autenticada \(sin SIWE\)$/, function() {
  /** no auth state */
});

Given(/la caché Redis almacena \{ key: "[^"]+", value: [\d_]+n \}$/, function() {
  /** Redis cache setup */
});

Given(/la caché está stale \(> 30s\)$/, function() {
  /** cache staleness */
});

Given(/Redis tiene balance player-42 = "\d+"$/, function() {
  /** Redis balance setup */
});

Given(/on-chain Vault tiene balanceOf\(player-42\) = "\d+" \(difference = [\d.]+ USDC\)$/, function() {
  /** on-chain discrepancy */
});

Given(/un jugador "[^"]+" con balance total = \d+ USDC$/, function() {
  /** escrow setup */
});

Given(/tiene \d+ ESCROW \(duelo activo\): [\d.]+ USDC cada uno \(\d+ USDC en escrow\)$/, function() {
  /** escrow quantity */
});

Given(/un jugador "[^"]+" con escrow de [\d.]+ USDC en duelo [A-Z\d-]+$/, function() {
  /** escrow refund setup */
});

Given(/un jugador "[^"]+" envía deposit [\d.]+ USDC con status "[\w]+"$/, function() {
  /** pending deposit setup */
});

When(/se llama readContract\({[^}]+}\)$/, function() {
  /** on-chain read */
});

When(/el jugador consulta su saldo$/, function() {
  /** balance query */
});

When(/el worker detecta discrepancia \(on-chain read vs Redis\)$/, function() {
  /** sync detection */
});

When(/consulta el saldo de "[^"]+" \(otro jugador\) en la pantalla de matchmaking$/, function() {
  /** other player query */
});

When(/intenta GET \/api\/wallet\/balance$/, function() {
  /** unauthenticated request */
});

When(/el jugador consulta su saldo disponible$/, function() {
  /** available balance query */
});

When(/el jugador consulta balance antes de que la tx se confirme$/, function() {
  /** pending tx balance query */
});

When(/el worker detecta DuelCancelled on-chain y procesa el reembolso$/, function() {
  /** refund processing */
});

Then(/la lectura on-chain devuelve el saldo exacto del jugador \(como BigInt \/ string\)$/, function() {
  /** on-chain read was called */
});

Then(/el worker lo convierte a formato humano: formatUnits\(balance, 6\) = "[^"]+"$/, function() {
  /** formatUnits conversion */
});

Then(/se muestra en la UI "[^"]+"$/, function() {
  /** UI display assertion */
});

Then(/el worker devuelve balance de Redis: \{ balance: [\d.]+, source: "[^"]+" \}$/, function() {
  /** cache balance returned */
});

Then(/si la caché está stale \(> 30s\), se refresca on-chain en background$/, function() {
  /** stale cache refresher */
});

Then(/se notifica cuando la caché se actualiza$/, function() {
  /** cache update notification */
});

Then(/el worker actualiza Redis a la valor on-chain correcto de "\d+"$/, function() {
  /** Redis sync after on-chain read */
});

Then(/emite \{ type: "[^"]+", balance: [\d.]+, source: "[^"]+" \}$/, function() {
  /** sync event emission */
});

Then(/un evento de alerta \{ event: "[^"]+", discrepancy: "[^"]+", playerId \}$/, function() {
  /** alert event emission */
});

Then(/se muestra el balance solo si el otro jugador lo hizo público explícitamente$/, function() {
  /** public/private visibility */
});

Then(/si no es público, se muestra "-" o "No revelado"$/, function() {
  /** non-public display */
});

Then(/el servidor rechaza con 401 \{ errorCode: "[^"]+" \}$/, function() {
  /** auth rejection */
});

Then(/no revela ningún balance \(ni el de ningún jugador\)$/, function() {
  /** balance leak prevention */
});

Then(/el worker devuelve \{ available: \d+, escrowed: \d+, total: \d+ \}$/, function() {
  /** balance breakdown */
});

Then(/no puede retirar los \d+ USDC en escrow mientras el duelo esté activo$/, function() {
  /** escrow locked during duel */
});

Then(/el escrow de [\d.]+ USDC se libera de vuelta al balance "[^"]*"$/, function() {
  /** escrow refund */
});

Then(/se actualiza \{ available: \d+, escrowed: \d+, total: \d+ \}$/, function() {
  /** post-refund balance update */
});

Then(/se notifica \{ type: "[^"]+", amount: \d+ \} por WS$/, function() {
  /** WS notification */
});

Then(/el worker devuelve \{ available: \d+, pending: \d+, projected: \d+ \}$/, function() {
  /** pending balance query */
});

Then(/la tx de depósito fal/, function() {
  /** tx failure */
});

Then(/si la tx falla, se elimina el pending y se muestra \{ available: \d+, pending: \d+ \}$/, function() {
  /** pending removal on tx failure */
});

Then(/la tx de depósito se confirma$/, function() {
  /** tx confirmation */
});

Then(/si la tx se confirma, se actualiza a \{ available: \d+, pending: \d+ \}$/, function() {
  /** pending to available update */
});

Given(/un jugador "[^"]+" autenticado con saldo = [\d.]+ USDC$/, function() {
  /** auth-deposit: authenticated player with balance */
});

Then(/el saldo permanece en [\d.]+ USDC \(sin cambios\)$/, function() {
  /** auth-withdraw: balance unchanged */
});

When(/el jugador canceló el duelo exitosamente$/, function() {
  /** auth-balance: duel cancelled */
});

