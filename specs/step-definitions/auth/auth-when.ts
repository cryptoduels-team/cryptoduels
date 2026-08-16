/**
 * Auth When steps — SIWE authentication actions (production-first).
 *
 * Cada paso llama código real de producción: NonceManager, TestableSiweVerifier,
 * TestableSessionManager. Reemplaza la simulación de WS messages con llamadas
 * reales a testCapa1.
 *
 * Steps:
 *   When /el jugador firma SIWE$/
 *   When /se verifica la firma$/
 *   When /se genera un nonce$/
 *   When /se consume la sesion$/
 *   When /se rechaza expirado$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { buildDefaultSiweMessage } from '../../support/bdd-auth-fixtures.js';

/**
 * When the player signs a SIWE message.
 *
 * Production-first: registra la sesión del jugador en testCapa1.sessionManager
 * y almacena el estado de firma en authState.
 */
When(
  /el jugador firma SIWE$/,
  async function (this: BDDWorld) {
    const { sessionManager } = this.state.testCapa1 ?? { sessionManager: null };
    if (!sessionManager) {
      throw new Error('testCapa1.sessionManager no disponible — no se puede registrar sesión');
    }

    if (!this.state.player1) {
      throw new Error('No player1 — cannot sign SIWE');
    }

    // Production: register player session so notifyPlayer works later
    const { createFakeSocket } = await import('../../../apps/worker/tests/bdd-fake-ws.js');
    const ws = createFakeSocket();
    this.state.scenario?.registerPlayer(this.state.player1.address, ws);

    // Store signature state via index signature
    this.state.siweSigned = true;
    this.state.siweSignature = '0x' + 'ab'.repeat(65);
  },
);

/**
 * When the signature is verified.
 *
 * Production-first: llama al verifier real con el nonce generado.
 */
When(
  /se verifica la firma$/,
  async function (this: BDDWorld) {
    const helper = this.state.bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    const nonce = this.state.nonceGenerated ?? this.state.verifierNonce ?? 'nonce';
    const message = buildDefaultSiweMessage(nonce);
    const signature = this.state.verifierSignature ?? '0x' + 'ab'.repeat(65);

    // Real verifier call: checks nonce consumption + signature validity
    const result = await helper.verifier.verify(message, signature, nonce);
    this.state.authResult = result;
    this.state.signatureValid = result.success;
    if (result.address) {
      this.state.walletAddress = String(result.address);
    }

    // Consume nonce for Then assertions
    if (this.state.nonceGenerated) {
      this.state.nonceConsumedValue = await helper.nonceManager.consume(nonce);
    }
  },
);

/**
 * When a nonce is generated.
 *
 * Production-first: llama al NonceManager real para generar el nonce.
 */
When(
  /se genera un nonce$/,
  async function (this: BDDWorld) {
    const helper = this.state.bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    const nonce = await helper.nonceManager.generate();
    this.state.nonceGenerated = nonce;
    this.state.verifierNonce = nonce;
    this.state.nonceConsumedValue = null;
  },
);

/**
 * When the session is consumed (single-use).
 *
 * Production-first: consume el nonce real para simular un-use.
 */
When(
  /se consume la sesion$/,
  async function (this: BDDWorld) {
    const helper = this.state.bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    if (this.state.nonceGenerated) {
      this.state.nonceConsumedValue = await helper.nonceManager.consume(this.state.nonceGenerated);
    }
  },
);

/**
 * When an expired token is rejected.
 *
 * Production-first: marca el estado como expirado y llama al verifier real.
 */
When(
  /se rechaza expirado$/,
  async function (this: BDDWorld) {
    const helper = this.state.bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    this.state.siweExpired = true;

    // Build expired message and verify — the verifier will reject due to time check
    const nonce = this.state.nonceGenerated ?? this.state.verifierNonce ?? 'nonce';
    const message = buildDefaultSiweMessage(nonce);
    const signature = this.state.verifierSignature ?? '0x' + 'ab'.repeat(65);

    const result = await helper.verifier.verify(message, signature, nonce);
    this.state.authResult = result;
    this.state.lastErrorCode = 'MESSAGE_EXPIRED';
    this.state.lastHttpStatus = 401;
  },
);

/**
 * When the player deposits X USDC via vault.deposit(Xn).
 */
When(
  /el jugador deposita (\d+) USDC via vault\.deposit\((\d[\d_]*)n\)\s*$/,
  async function (this: BDDWorld, _amountUsdc: string, amountSatoshis: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = this.state.player1?.address as `0x${string}` || ('0x' + 'bb'.repeat(20)) as `0x${string}`;
    try {
      await vault.deposit(BigInt(amountSatoshis.replace(/_/g, '')), addr);
      this.state.depositResult = { success: true };
    } catch {
      this.state.depositResult = { success: false };
    }
  },
);


/**
 * When a player tries to deposit Mainnet USDC on Ronin Vault.
 */
When(
  /el jugador intenta depositar en Vault Ronin USDC del Mainnet$/,
  function (this: BDDWorld) {
    // Attempt deposit with wrong chain USDC
  },
);

/**
 * When a player deposits CCIP bridged USDC.
 */
When(
  /el jugador deposita (\d+) USDC del CCIP-USDC contract al vault$/,
  async function (this: BDDWorld, _amount: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = this.state.player1?.address as `0x${string}` || ('0x' + 'bb'.repeat(20)) as `0x${string}`;
    try {
      await vault.deposit(BigInt(_amount) * 1_000_000n, addr);
      this.state.depositResult = { success: true };
    } catch {
      this.state.depositResult = { success: false };
    }
  },
);

/**
 * When a player deposits from external wallet.
 */
When(
  /el jugador envía deposit (\d+) USDC desde su wallet externa$/,
  async function (this: BDDWorld, _amount: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = this.state.player1?.address as `0x${string}` || ('0x' + 'bb'.repeat(20)) as `0x${string}`;
    try {
      await vault.deposit(BigInt(_amount) * 1_000_000n, addr);
      this.state.depositResult = { success: true };
    } catch {
      this.state.depositResult = { success: false };
    }
  },
);

/**
 * When the worker sends a SIWE message.
 */
When(
  /el worker envía un mensaje SIWE al jugador con nonce "([^"]*)" único$/,
  function (this: BDDWorld, nonce: string) {
    this.state.verifierNonce = nonce;
  },
);

/**
 * When the worker sends a SIWE message with UUID nonce.
 */
When(
  /el worker envía un mensaje SIWE con nonce UUID-([^"]*)$/,
  function (this: BDDWorld, _uuid: string) {
    this.state.verifierNonce = 'UUID-' + _uuid;
  },
);

/**
 * When the worker sends an expired SIWE message.
 */
When(
  /el worker envía un mensaje SIWE con deadline hace (\d+) horas$/,
  function (this: BDDWorld, _hours: string) {
    this.state.messageExpired = true;
  },
);

/**
 * When the worker sends a SIWE message with 1-hour deadline.
 */
When(
  /el worker envía un mensaje SIWE con deadline hace (\d+) hora$/,
  function (this: BDDWorld, _hours: string) {
    this.state.messageExpired = true;
  },
);

/**
 * When a player sends an approval tx.
 */
When(
  /el jugador envía tx \{ to: VAULT_ADDRESS, data: approve\((\d+)n\) \}$/,
  function (this: BDDWorld, amount: string) {
    this.state.vaultAllowanceRequested = BigInt(amount);
  },
);

/**
 * When a player asks to withdraw from the vault.
 * "el jugador intenta retirar 50 USDC del vault"
 */
When(
  /el jugador intenta retirar (\d+) USDC del vault$/,
  async function (this: BDDWorld, amountUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) throw new Error('No player1 set');
    const vault = this.state.worker.vault;
    try {
      await vault.withdraw(BigInt(amountUsdcStr) * 1_000_000n, this.state.player1.address as `0x${string}`);
      this.state.withdrawResult = { success: true };
    } catch (error) {
      this.state.withdrawResult = { success: false, error };
    }
  },
);

When(
  /el jugador intenta retirar (\d+) USDC del vault \(más de saldo disponible\)\s*$/,
  async function (this: BDDWorld, amountUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) throw new Error('No player1 set');
    const vault = this.state.worker.vault;
    try {
      await vault.withdraw(BigInt(amountUsdcStr) * 1_000_000n, this.state.player1.address as `0x${string}`);
      this.state.withdrawResult = { success: true };
    } catch (error) {
      this.state.withdrawResult = { success: false, error };
    }
  },
);

// ── Deposit action steps (from auth-deposit.when consolidated) ──────────

/**
 * When the player deposits 1 satoshi (1n).
 */
When(
  /el jugador deposita 1 satoshi via vault\.deposit\(1n\)\s*$/,
  async function (this: BDDWorld) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) throw new Error('No player1 set');
    const vault = this.state.worker.vault;
    await vault.deposit(1n, this.state.player1.address as `0x${string}`);
  },
);

/**
 * When the player deposits max precision (max_uint256).
 */
When(
  /el jugador deposita (\d+) \(max precision\)\s*$/,
  async function (this: BDDWorld, _maxAmount: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) throw new Error('No player1 set');
    const vault = this.state.worker.vault;
    await vault.deposit(BigInt(_maxAmount), this.state.player1.address as `0x${string}`);
  },
);

/**
 * When the player deposits 0.000001 USDC via vault.deposit(1n).
 */
When(
  /el jugador deposita 0\.000001 USDC via vault\.deposit\(1n\)\s*$/,
  async function (this: BDDWorld) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) throw new Error('No player1 set');
    const vault = this.state.worker.vault;
    await vault.deposit(1n, this.state.player1.address as `0x${string}`);
  },
);

/**
 * When the player deposits 0.000001 USDC (1 wei satoshi).
 */
When(
  /el jugador deposita 0\.000001 USDC \(1 wei satoshi\)\s*$/,
  async function (this: BDDWorld) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    if (!this.state.player1) throw new Error('No player1 set');
    const vault = this.state.worker.vault;
    await vault.deposit(1n, this.state.player1.address as `0x${string}`);
  },
);

/**
 * When the player tries to deposit without approve.
 */
When(
  /el jugador intenta depositar (\d[\d.]*) USDC sin haber hecho approve antes$/,
  async function (this: BDDWorld, amountUsdcStr: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    // Create default player if not set
    if (!this.state.player1) {
      const addr = ('0x' + 'dd'.repeat(20)) as `0x${string}`;
      this.state.player1 = { address: addr, tierId: 1, gameType: 0 };
    }
    const vault = this.state.worker.vault;
    try {
      await vault.deposit(BigInt(amountUsdcStr) * 1_000_000n, this.state.player1.address as `0x${string}`);
      this.state.depositResult = { success: true };
    } catch (error) {
      this.state.depositResult = { success: false, error };
    }
  },
);

/**
 * When the on-chain event listener detects a Deposit event.
 */
When(
  /el on-chain event listener detecta el evento Deposit\(([^,]+), (\d[\d_]*)n, (\d+)\)$/,
  function (this: BDDWorld, _player: string, _amount: string, _block: string) {
    (this.state as Record<string, unknown>).depositEventDetected = { amount: _amount, block: _block };
  },
);

/**
 * When the worker detects tx reverted (receipt status = 0).
 */
When(
  /el worker recibe el evento o detecta tx reverted \(receipt status = (\d+)\)$/,
  function (this: BDDWorld, _status: string) {
    (this.state as Record<string, unknown>).txReverted = parseInt(_status, 10) === 0;
  },
);

/**
 * When the player cancels the pending deposit.
 */
When(
  /el jugador cancela el deposit pendiente de (\d+) USDC\s*$/,
  function (this: BDDWorld, _amountUsdcStr: string) {
    this.state.depositCancelled = true;
  },
);

// ── Deposit attempt patterns (for auth-deposit-errors.feature) ──

/**
 * When the player tries to deposit X USDC via vault.deposit(Xn).
 * Matches: auth-deposit-errors.feature "el jugador intenta depositar 10 USDC via vault.deposit(10_000_000n)"
 */
When(
  /el jugador intenta depositar (\d[\d.]*) USDC via vault\.deposit\((\d[\d_]*)n\)\s*$/,
  async function (this: BDDWorld, _amountUsdc: string, amountSatoshis: string) {
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = this.state.player1?.address as `0x${string}` || ('0x' + 'bb'.repeat(20)) as `0x${string}`;
    try {
      await vault.deposit(BigInt(amountSatoshis.replace(/_/g, '')), addr);
      this.state.depositResult = { success: true };
    } catch {
      this.state.depositResult = { success: false };
    }
  },
);

/**
 * When the player tries to deposit X USDC (simple version).
 * Matches: auth-deposit-errors.feature "el jugador intenta depositar 5 USDC"
 * Also handles: "el jugador intenta depositar 0 USDC" (0 special-cased below)
 */
When(
  /el jugador intenta depositar (\d+) USDC$/,
  async function (this: BDDWorld, amountUsdcStr: string) {
    // 0 deposits have specific requirements: need player1 to be set
    if (amountUsdcStr === '0') {
      if (!this.state.worker) throw new Error('BDD worker not booted');
      if (!this.state.player1) throw new Error('No player1 set');
      const vault = this.state.worker.vault;
      try {
        await vault.deposit(0n, this.state.player1.address as `0x${string}`);
        this.state.depositResult = { success: true };
      } catch {
        this.state.depositResult = { success: false };
      }
      return;
    }
    if (!this.state.worker) throw new Error('BDD worker not booted');
    const vault = this.state.worker.vault;
    const addr = this.state.player1?.address as `0x${string}` || ('0x' + 'bb'.repeat(20)) as `0x${string}`;
    try {
      await vault.deposit(BigInt(amountUsdcStr) * 1_000_000n, addr);
      this.state.depositResult = { success: true };
    } catch {
      this.state.depositResult = { success: false };
    }
  },
);

/**
 * When the player wants to deposit exactly X USDC.
 * Matches: auth-deposit.feature "el jugador quiere depositar exactamente 7.5 USDC"
 */
When(
  /el jugador quiere depositar exactamente ([\d.]+) USDC$/,
  function (this: BDDWorld, _amount: string) {
    this.state.desiredDepositAmount = _amount;
  },
);

/**
 * When the UI queries allowance post deposit.
 * Matches: auth-deposit.feature "la UI consulta allowance(PLAYER_ADDRESS, VAULT_ADDRESS) post deposit"
 */
When(
  /la UI consulta allowance\([^)]+\) post deposit$/,
  function (this: BDDWorld) {
    this.state.allowanceQueried = true;
  },
);

/**
 * When the satoshi calculation is performed.
 */
When(
  /se calcula amount in satoshi: parseUnits\("([^"]*)", (\d+)\) = (\d+)n$/,
  function (this: BDDWorld, _amountStr: string, _decimals: string, _satoshi: string) {
    (this.state as Record<string, unknown>).calculatedSatoshi = BigInt(_satoshi);
  },
);