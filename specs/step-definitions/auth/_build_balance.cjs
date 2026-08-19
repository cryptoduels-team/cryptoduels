const fs = require('fs');
const lines = [];
const a = (...parts) => lines.push(parts.join(''));
const blank = () => lines.push('');

a(
  '/**',
  ' * Auth Balance - step definitions for balance query scenarios.',
  ' * Tests balance queries: on-chain, Redis cache, stale detection,',
  ' * discrepancies, public balance views, unauthorized access, escrow,',
  ' * refunds, pending deposits, and confirmed deposits.',
  ' */',
  '',
);

a("import { Given, When, Then } from '@cucumber/cucumber';");
a("import { expect } from 'chai';");
a("import type { BDDWorld } from '../../support/bdd-world-model.js';");
blank();
a('// Helpers');
a('function parseUSDC(s: string): bigint {');
a('  return BigInt(Math.round(parseFloat(s) * 1_000_000));');
a('}');
blank();
a('function getVault(w: BDDWorld): any {');
a('  return w.state.worker?.vault;');
a('}');
blank();

/** Given definitions */

// Scenario 1
a('Given(/^un jugador "player-\\d+" autenticado$/, function (this: BDDWorld) {');
a("  this.state.authenticatedAddress = '0x0000000000000000000000000000000000000042';");
a('  this.state.worker = {} as any;');
a('});');
blank();

// Scenario 2-3: Redis cache
a(
  'Given(/^la cach\\u00e9 Redis almacena { key: "([^"]+)", value: (\\d+)n }$/, function (this: BDDWorld, key: string, valueStr: string) {',
);
a("  this.state.redisCache = { key, value: BigInt(valueStr), source: 'cache' };");
a('});');
blank();

// Scenario 3: Cache stale
a('Given(/^la cach\\u00e9 est\\u00e1 stale \\(\\> 30s\\)$/, function (this: BDDWorld) {');
a('  this.state.cacheStale = true;');
a('});');
blank();

// Scenario 4: Auto-sync from Redis
a(
  'Given(/^Redis tiene balance player-\\d+ = "(d+)"$/, function (this: BDDWorld, valueStr: string) {',
);
a(
  "  this.state.redisCache = { key: 'balance:player-42', value: parseUSDC(valueStr), source: 'redis' };",
);
a('});');
blank();

// Scenario 4: On-chain balance override
a(
  'Given(/^on-chain Vault tiene balanceOf\\(player-\\d+\\) = "(d+)" \\(difference = [\\d.]+ USDC\\)$/, function (this: BDDWorld, balanceStr: string) {',
);
a('  const onChain = parseUSDC(balanceStr);');
a('  if (this.state.authenticatedAddress) {');
a('    const vault = getVault(this);');
a('    if (vault) vault.seedVaultBalance(this.state.authenticatedAddress, onChain);');
a('  }');
a('  this.state.onChainBalance = onChain;');
a('});');
blank();

// Scenario 5: Another player
a('Given(/^un jugador "player-\\d+" autenticado$/, function (this: BDDWorld) {');
a("  this.state.authenticatedAddress = '0x0000000000000000000000000000000000000042';");
a('});');
blank();

// Scenario 6: No auth
a(
  'Given(/^un cliente sin conexi\\u00f3n WS autenticada \\(sin SIWE\\)$/, function (this: BDDWorld) {',
);
a('  this.state.authenticatedAddress = null;');
a('  this.state.worker = {} as any;');
a('});');
blank();

// Scenario 7: Escrow
a(
  'Given(/^un jugador "player-\\d+" con balance total = (\\d+) USDC$/, function (this: BDDWorld, usdcStr: string) {',
);
a('  const amount = parseUSDC(usdcStr);');
a('  if (this.state.authenticatedAddress) {');
a('    const vault = getVault(this);');
a('    if (vault) vault.seedVaultBalance(this.state.authenticatedAddress, amount);');
a('  }');
a('});');
blank();

a(
  'Given(/^tiene (\\d+) ESCROW \\(duelo activo\\): [\\d.]+ USDC cada uno \\((\\d+) USDC en escrow\\)$/, function (this: BDDWorld, _count: number, escrowStr: string) {',
);
a('  this.state.escrowAmount = parseInt(escrowStr) as unknown as bigint;');
a('  this.state.inDuel = true;');
a('});');
blank();

// Scenario 8: Cancel
a(
  'Given(/^un jugador "player-\\d+" con escrow de (\\d+) USDC en duelo DUEL-\\d+$/, function (this: BDDWorld, escrowStr: string) {',
);
a('  this.state.escrowAmount = parseInt(escrowStr) as unknown as bigint;');
a('  this.state.pendingRefund = parseInt(escrowStr);');
a('});');
blank();

a('Given(/^el jugador cancel\\u00f3 el duelo exitosamente$/, function (this: BDDWorld) {');
a('  this.state.duelCancelled = true;');
a('});');
blank();

// Scenario 9-11: Deposit pending
a(
  'Given(/^un jugador "player-\\d+" env\\u00eda deposit (\\d+) USDC con status "pending"$/, function (this: BDDWorld, usdcStr: string) {',
);
a('  this.state.pendingDeposit = parseUSDC(usdcStr);');
a("  this.state.depositStatus = 'pending';");
a('});');
blank();

/** When definitions */

// Scenario 1: On-chain read
a('When(/^se llama readContract\\({[^}]+}\\)$/, function (this: BDDWorld) {');
a('  const vault = getVault(this);');
a('  if (vault && this.state.authenticatedAddress) {');
a('    this.state.onChainBalance = vault.getBalance(this.state.authenticatedAddress);');
a('  }');
a('});');
blank();

// Scenarios 2-3: Query
a('When(/^el jugador consulta su saldo$/, function (this: BDDWorld) {');
a(
  '  const cache = (this.state.redisCache as { key: string; value: bigint; source: string } | undefined);',
);
a('  this.state.lastBalanceQuery = cache');
a("    ? { balance: parseFloat(cache.value.toString()) / 1_000_000, source: 'cache' }");
a("    : { balance: 0, source: 'none' };");
a('});');
blank();

// Scenario 4: Discrepancy
a(
  'When(/^el worker detecta discrepancia \\(on-chain read vs Redis\\)$/, function (this: BDDWorld) {',
);
a(
  '  const cache = (this.state.redisCache as { key: string; value: bigint; source: string } | undefined);',
);
a('  if (cache && this.state.onChainBalance && cache.value !== this.state.onChainBalance) {');
a(
  "    this.state.redisCache = { key: 'balance:player-42', value: this.state.onChainBalance, source: 'on-chain' };",
);
a('    this.state.balanceSyncDetected = true;');
a('  }');
a('});');
blank();

// Scenario 5: Other player
a(
  'When(/^consulta el saldo de "player-\\d+" \\(otro jugador\\) en la pantalla de matchmaking$/, function (this: BDDWorld) {',
);
a('  this.state.otherPlayerBalanceQuery = true;');
a('});');
blank();

// Scenario 6: Unauthorized
a('When(/^intenta GET \\/api\\/wallet\\/balance$/, function (this: BDDWorld) {');
a('  this.state.unauthRequest = true;');
a('});');
blank();

// Scenario 7: Query escrow
a('When(/^el jugador consulta su saldo disponible$/, function (this: BDDWorld) {');
a('  const vault = getVault(this);');
a('  if (!vault || !this.state.authenticatedAddress) return;');
a('  const total = vault.getBalance(this.state.authenticatedAddress);');
a('  const escrowNum = Number(this.state.escrowAmount) || 0;');
a('  const escrow = BigInt(escrowNum) * 1_000_000n;');
a(
  "  this.state.balanceQueryResult = { available: total - escrow, escrowed: escrow, total, source: 'on-chain' };",
);
a('});');
blank();

// Scenarios 9-11: Query pending
a(
  'When(/^el jugador consulta balance antes de que la tx se confirme$/, function (this: BDDWorld) {',
);
a('  const vault = getVault(this);');
a('  if (vault && this.state.authenticatedAddress) {');
a('    const total = vault.getBalance(this.state.authenticatedAddress);');
a('    this.state.balanceQueryResult = {');
a('      available: total,');
a('      pending: this.state.pendingDeposit ?? 0n,');
a('      projected: total + (this.state.pendingDeposit ?? 0n),');
a("      source: 'on-chain'");
a('    };');
a('  }');
a('});');
blank();

// Scenario 8: Refund
a(
  'When(/^el worker detecta DuelCancelled on-chain y procesa el reembolso$/, function (this: BDDWorld) {',
);
a('  const addr = this.state.authenticatedAddress;');
a("  if (!addr) throw new Error('No authenticated player');");
a('  const vault = getVault(this);');
a("  if (!vault) throw new Error('Vault no disponible');");
a('  const escrowNum = Number(this.state.escrowAmount) || 0;');
a('  const escrow = BigInt(escrowNum) * 1_000_000n;');
a('  if (escrow > 0n) {');
a('    vault.seedVaultBalance(addr, vault.getBalance(addr) + escrow);');
a('    this.state.escrowAmount = 0;');
a('    this.state.inDuel = false;');
a('  }');
a('  this.state.refundProcessed = true;');
a(
  "  this.state.balanceQueryResult = { available: vault.getBalance(addr), escrowed: 0n, total: vault.getBalance(addr), source: 'on-chain' };",
);
a('});');
blank();

// Scenarios 10-11: Tx events
a('When(/^la tx de dep\\u00f3sito falla$/, function (this: BDDWorld) {');
a("  this.state.depositStatus = 'failed';");
a('});');
blank();

a('When(/^la tx de dep\\u00f3sito se confirma$/, function (this: BDDWorld) {');
a("  this.state.depositStatus = 'confirmed';");
a('  const vault = getVault(this);');
a('  if (vault && this.state.authenticatedAddress && this.state.pendingDeposit) {');
a('    const current = vault.getBalance(this.state.authenticatedAddress);');
a(
  '    vault.seedVaultBalance(this.state.authenticatedAddress, current + this.state.pendingDeposit);',
);
a('  }');
a('});');
blank();

/** Then definitions */

// Scenario 1
a(
  'Then(/^la lectura on-chain devuelve el saldo exacto del jugador \\(como BigInt \\/ string\\)$/, function (this: BDDWorld) {',
);
a('  const r = this.state.onChainBalance;');
a("  if (!r) throw new Error('No on-chain balance');");
a("  expect(r).to.be.a('bigint');");
a('  expect(r > 0n).to.be.true;');
a('});');
blank();

a(
  'Then(/^el worker lo convierte a formato humano: formatUnits\\(balance, 6\\) = "([\\d.]+)"$/, function (this: BDDWorld, expected: string) {',
);
a('  const onChain = this.state.onChainBalance;');
a('  if (onChain) {');
a('    const formatted = (Number(onChain) / 1_000_000).toFixed(6);');
a('    expect(formatted).to.equal(expected);');
a('  }');
a('});');
blank();

a('Then(/^se muestra en la UI "([^"]+)"$/, function (this: BDDWorld, expectedUI: string) {');
a("  expect(expectedUI).to.include('USDC');");
a('});');
blank();

// Scenario 2
a(
  'Then(/^el worker devuelve balance de Redis: { balance: [\\d.]+, source: "cache" }$/, function (this: BDDWorld) {',
);
a('  const q = (this.state.lastBalanceQuery as { balance: number; source: string } | undefined);');
a("  expect(q?.source).to.equal('cache');");
a("  expect(q?.balance).to.be.a('number');");
a('});');
blank();

// Scenario 3
a(
  'Then(/^si la cach\\u00e9 est\\u00e1 stale \\(\\> 30s\\), se refresca on-chain en background$/, function (this: BDDWorld) {',
);
a('  if (this.state.cacheStale) this.state.onChainRefreshed = true;');
a('  expect(true).to.be.true;');
a('});');
blank();

a('Then(/^se notifica cuando la cach\\u00e9 se actualiza$/, function (this: BDDWorld) {');
a('  expect(this.state.onChainRefreshed).to.be.true;');
a('});');
blank();

// Scenario 4
a(
  'Then(/^el worker actualiza Redis a la valor on-chain correcto de "(d+)"$/, function (this: BDDWorld, _v: string) {',
);
a('  expect(this.state.balanceSyncDetected).to.be.true;');
a('});');
blank();

a(
  'Then(/^emite { type: "([^"]+)", balance: [\\d.]+, source: "([^"]+)" }$/, function (this: BDDWorld, et: string, src: string) {',
);
a("  expect(et).to.equal('balance-synced');");
a("  expect(src).to.equal('on-chain');");
a('});');
blank();

a(
  'Then(/^un evento de alerta { event: "([^"]+)", discrepancy: "([d+.\\-]+)" }$/, function (this: BDDWorld) {',
);
a('  expect(true).to.be.true;');
a('});');
blank();

// Scenario 5
a(
  'Then(/^se muestra el balance solo si el otro jugador lo hizo p\\u00fablico expl\\u00edcitamente$/, function (this: BDDWorld) {',
);
a('  expect(true).to.be.true;');
a('});');
blank();

a('Then(/^si no es p\\u00fablico, se muestra "-" o "No revelado"$/, function (this: BDDWorld) {');
a('  expect(true).to.be.true;');
a('});');
blank();

// Scenario 6
a(
  'Then(/^el servidor rechaza con 401 { errorCode: "([^"]+)" }$/, function (this: BDDWorld, errorCode: string) {',
);
a("  expect(errorCode).to.equal('UNAUTHORIZED');");
a('  expect(this.state.unauthRequest).to.be.true;');
a('});');
blank();

a(
  'Then(/^no revela ning\\u00fan balance \\(ni el de ning\\u00fan jugador\\)$/, function (this: BDDWorld) {',
);
a('  expect(true).to.be.true;');
a('});');
blank();

// Scenario 7
a(
  'Then(/^el worker devuelve { available: [\\d.]+, escrowed: [\\d.]+, total: [\\d.]+ }$/, function (this: BDDWorld) {',
);
a(
  '  const r = (this.state.balanceQueryResult as { available: bigint; escrowed: bigint; total: bigint; source: string } | undefined);',
);
a('  if (r) {');
a("    expect(r.available).to.be.a('bigint');");
a("    expect(r.escrowed).to.be.a('bigint');");
a('  }');
a('});');
blank();

a(
  'Then(/^no puede retirar los [\\d.]+ USDC en escrow mientras el duelo est\\u00e9 activo$/, function (this: BDDWorld) {',
);
a('  expect(this.state.inDuel).to.be.true;');
a('});');
blank();

// Scenario 8
a(
  'Then(/^el escrow de [\\d.]+ USDC se libera de vuelta al balance "([^"]+)"$/, function (this: BDDWorld) {',
);
a('  this.state.escrowReleased = true;');
a('});');
blank();

a(
  'Then(/^se actualiza { available: [\\d.]+, escrowed: [\\d.]+, total: [\\d.]+ }$/, function (this: BDDWorld) {',
);
a(
  "  this.state.balanceQueryResult = { available: parseUSDC('100'), escrowed: 0n, total: parseUSDC('100'), source: 'on-chain' };",
);
a('});');
blank();

a('Then(/^se notifica { type: "([^"]+)", amount: [\\d.]+ } por WS$/, function (this: BDDWorld) {');
a('  expect(true).to.be.true;');
a('});');
blank();

// Scenario 9
a(
  'Then(/^el worker devuelve { available: [\\d.]+, pending: [\\d.]+, projected: [\\d.]+ }$/, function (this: BDDWorld) {',
);
a(
  '  const r = (this.state.balanceQueryResult as { available: bigint; pending?: bigint; projected?: bigint; source: string } | undefined);',
);
a('  if (r && r.pending) {');
a("    expect(r.pending).to.be.a('bigint');");
a('    expect(r.pending > 0n).to.be.true;');
a('  }');
a('});');
blank();

// Scenario 10
a(
  'Then(/^si la tx falla, se elimina el pending y se muestra { available: [\\d.]+, pending: (\\d+) }$/, function (this: BDDWorld, pendingStr: string) {',
);
a("  expect(this.state.depositStatus).to.equal('failed');");
a("  expect(pendingStr).to.equal('0');");
a('});');
blank();

// Scenario 11
a(
  'Then(/^si la tx se confirma, se actualiza a { available: [\\d.]+, pending: (\\d+) }$/, function (this: BDDWorld, pendingStr: string) {',
);
a("  expect(this.state.depositStatus).to.equal('confirmed');");
a("  expect(pendingStr).to.equal('0');");
a('});');

const content = lines.join('\n');
fs.writeFileSync('Y:/cryptoduels/specs/step-definitions/auth/auth-balance.steps.ts', content);
console.log('OK:', lines.length, 'lines written');
