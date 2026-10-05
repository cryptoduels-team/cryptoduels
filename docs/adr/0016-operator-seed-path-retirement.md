# Retiro del path de semilla operatoria (fulfillExternalSeed)

**Estado**: Aceptado
**Fecha**: 2026-10-05
**Supersede**: ningún ADR anterior — el path de semilla operatoria fue eliminado de forma irreversible.

## Contexto

CryptoDuels VRF utiliza el coordinator de Ronin para proveer aleatoriedad verificable. El flujo principal (post-PR #1324) es:

1. El worker llama a `createDuel()` en el Vault.
2. El Vault llama a `requestDuelSeed()` que envía una solicitud al VRF coordinator de Ronin.
3. El coordinator retorna un callback a `rawFulfillRandomSeed(bytes32 reqHash, uint256 randomSeed)`.
4. El Vault almacena el seed y el worker lo consume via `resolve()`.

Históricamente, existió un path alternativo llamado `fulfillExternalSeed` (referenciado en docs/ y en código) que permitía al operator insertar manualmente un seed de VRF en lugar de depender del coordinator de Ronin. Este path fue una vía de emergencia para testnet o para situaciones donde el VRF coordinator estaba caído.

Después del PR #1324, este path fue completamente eliminado:

- `grep -rn 'fulfillExternalSeed'` devuelve cero resultados en `docs/`, `contracts/`, y `apps/`.
- El VRF coordinator de Ronin es ahora la única fuente de aleatoriedad.
- La función `rawFulfillRandomSeed` tiene un guard `OnlyCoordinator(msg.sender)` que rechaza cualquier caller que no sea el coordinator.

El flujo actual de VRF es:

```
Vault.createDuel() → requestVRF → Ronin VRF Coordinator → rawFulfillRandomSeed(onlyCoordinator) → Vault.storeSeed → GameResolver.resolve()
```

## Decisión

1. **Eliminar `fulfillExternalSeed`**: no existen referencias a esta función en el código ni en la documentación. No se documenta como un path activo. Si hubo código obsoleto que lo referenciaba, ya fue eliminado.
2. **Única fuente de randoms**: el VRF coordinator de Ronin es la única fuente de aleatoriedad para juegos VRF. No hay mecanismo alternativo de semilla.
3. **Guard `OnlyCoordinator`**: `rawFulfillRandomSeed` en el VRFConsumer rechaza cualquier caller que no sea el coordinator. No se puede inyectar un seed arbitrario.

## Consecuencias

### Positivas
- **Seguridad**: no hay path alternativo que pueda inyectar seeds arbitrarios. La única fuente de randoms es el coordinator de Ronin, que es criptográficamente verificable.
- **Simplicidad**: eliminar un path de emergencia reduce la superficie de ataque y la complejidad del sistema.
- **Claridad de documentación**: los docs ya no mencionan `fulfillExternalSeed` — cero hits en grep.

### Negativas
- **Dependencia total del coordinator**: si el VRF coordinator de Ronin está caído, no hay fallback. Los duelos creados no se resolverán hasta que el coordinator recupere. El timeout de `emergencyTimeoutBlocks` (default 300 bloques ≈ 10 min) proporciona una salida de emergencia via `emergencyCancel()`.
- **No se puede mockear on-chain**: en mainnet, no se puede usar un coordinator mock. Los tests usan `MockVRFCoordinator` (contracts/test/) pero esa es una abstracción de testing, no un path en producción.

### Trade-off
Se sacrifica la resiliencia de tener un path alternativo de semilla (para cuando el coordinator de Ronin está caído) por seguridad (un path alternativo es un vector de ataque). La mitigación para coordinator caído es el timeout de `emergencyTimeoutBlocks` + `emergencyCancel()`.

## Alternativas Consideradas

- **Mantener `fulfillExternalSeed` como admin-only**: Rechazada — incluso con acceso admin, tener un path alternativo de semilla es un vector de ataque. Si la key admin se compromete, el attacker puede manipular cualquier resultado. El coordinator de Ronin es una fuente externa criptográficamente verificable — mucho más segura.
- **Mantener `fulfillExternalSeed` solo para testnet**: Rechazada — el código de testnet (TestnetVRFCoordinator) existe en `contracts/test/` pero no se mezcla con el código de producción. La separación de directorios es suficiente; no se necesita un path alternativo en el contrato principal.
- **Usar block.prevrandao como fallback**: Rechazada — `block.prevrandao` es manipulable por miners/validators (ver TestnetVRFCoordinator doc security warning). No es criptográficamente seguro para mainnet.