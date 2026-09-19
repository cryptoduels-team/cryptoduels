import { DUEL_FIELD } from './constants.js';
/**
 * Resuelve un duelo via VRF coordinator con la seed dada.
 *
 * Encapsula el patrón estándar repetido en 50+ tests:
 *   1. lee `vrfRequestHash` del duel struct (índice `DUEL_FIELD.vrfRequestHash`)
 *   2. llama `vrfCoordinator.fulfillRandomSeed(vault, reqHash, seed)`
 *   3. devuelve el tx hash por si el caller necesita el receipt
 *
 * NO cubre (intencionalmente — necesitan setup adversarial inline):
 *   - Llamar `rawFulfillRandomSeed` desde non-coordinator (test de auth)
 *   - Resolver con `reqHash` arbitrario que no proviene del duel
 *
 * Uso:
 *
 *   await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
 */
export async function resolveDuelWithSeed(opts) {
    const { vault, vrfCoordinator, duelId, seed } = opts;
    const duel = await vault.read.duels([duelId]);
    const reqHash = duel[DUEL_FIELD.vrfRequestHash];
    return vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, seed]);
}
//# sourceMappingURL=duels.js.map