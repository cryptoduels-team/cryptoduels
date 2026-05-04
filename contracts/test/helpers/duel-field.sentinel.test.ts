import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DUEL_FIELD, DuelStatus } from './constants.js';
import { withActiveDuelFixture } from './fixtures.js';

/**
 * Sentinel: valida que `DUEL_FIELD.X` apunta al campo correcto del struct
 * `Duel` en `CryptoDuelsVault.sol`.
 *
 * Por qué este test existe — context histórico:
 *   En PR #252 se añadió `DUEL_FIELD.status = 6` (incorrecto — el real es 5).
 *   El bug pasó undetected en el review enterprise porque el `assert.deepEqual`
 *   del test que usaba `[6]` comparaba `createdBlock` contra `createdBlock`
 *   (mismo bloque sin `mine()`), pasando "trivialmente" sin verificar `status`.
 *   PR #253 corrigió `DUEL_FIELD.status = 5` y este sentinel previene la
 *   regresión leyendo el struct on-chain real y verificando el TIPO de cada
 *   campo (un índice mal apuntaría a otro tipo, falla `assert.equal`).
 *
 * Si el contrato cambia el orden del struct `Duel`:
 *   1. Actualiza `DUEL_FIELD` en `helpers/constants.ts`
 *   2. Este sentinel falla → debug → ajuste → verde
 *
 * Cubre `INV-StructFieldsAlignment` — invariante implícito que SECURITY.md
 * no enumera pero que sostiene a todos los demás (toda lectura del struct
 * via tupla depende de él).
 */

describe('Sentinel: DUEL_FIELD index alignment', () => {
  it('cada DUEL_FIELD.X apunta al campo correcto del struct on-chain', async () => {
    const { vault, player1, player2 } = await withActiveDuelFixture();
    const duel = await vault.read.duels([1n]);

    // Tier 1, CoinFlip → valores conocidos del fixture
    // Verificación por TIPO + VALOR conocido. Si un índice apunta a otro
    // campo, falla aquí porque el tipo no coincide o el valor está fuera de
    // rango esperado.

    // player1 (address): primera dirección del duel
    assert.equal(
      String(duel[DUEL_FIELD.player1]).toLowerCase(),
      player1.account.address.toLowerCase(),
      'DUEL_FIELD.player1 debería apuntar al player1',
    );

    // player2 (address)
    assert.equal(
      String(duel[DUEL_FIELD.player2]).toLowerCase(),
      player2.account.address.toLowerCase(),
      'DUEL_FIELD.player2 debería apuntar al player2',
    );

    // amount (bigint): tier 1 = 5 USDC = 5_000_000n
    assert.equal(typeof duel[DUEL_FIELD.amount], 'bigint', 'amount debería ser bigint');
    assert.equal(duel[DUEL_FIELD.amount], 5_000_000n, 'amount tier 1 = 5 USDC');

    // gameType (number 0-255): CoinFlip = 0
    assert.equal(typeof duel[DUEL_FIELD.gameType], 'number', 'gameType debería ser number (uint8)');
    assert.equal(duel[DUEL_FIELD.gameType], 0, 'gameType del fixture es CoinFlip (0)');

    // tier (number 0-255): tier 1
    assert.equal(typeof duel[DUEL_FIELD.tier], 'number', 'tier debería ser number (uint8)');
    assert.equal(duel[DUEL_FIELD.tier], 1, 'tier del fixture es 1');

    // status (number 0-255): ACTIVE tras createDuel — KEY GUARD del bug histórico
    assert.equal(typeof duel[DUEL_FIELD.status], 'number', 'status debería ser number (uint8 enum)');
    assert.equal(
      duel[DUEL_FIELD.status],
      DuelStatus.ACTIVE,
      'status tras createDuel debería ser ACTIVE — si falla, DUEL_FIELD.status apunta al campo equivocado',
    );

    // createdBlock (bigint): número de bloque > 0
    assert.equal(typeof duel[DUEL_FIELD.createdBlock], 'bigint', 'createdBlock debería ser bigint');
    assert.ok(
      (duel[DUEL_FIELD.createdBlock] as bigint) > 0n,
      'createdBlock debería ser > 0 (block number real)',
    );

    // vrfRequestHash (bytes32 string): empieza por 0x y tiene 66 chars
    const reqHash = duel[DUEL_FIELD.vrfRequestHash] as string;
    assert.equal(typeof reqHash, 'string', 'vrfRequestHash debería ser string (hex bytes32)');
    assert.ok(reqHash.startsWith('0x'), 'vrfRequestHash debería empezar por 0x');
    assert.equal(reqHash.length, 66, 'vrfRequestHash debería ser 32 bytes (66 chars con 0x)');
  });
});
