# Upgrade Security — slither-check-upgradeability Reference

Detalla el uso completo de `slither-check-upgradeability` y las lecciones del Ronin Bridge hack (ago 2024) para CryptoDuels.

---

## Ronin Bridge Hack — Lección de inicializadores versionados (ago 2024)

**Pérdida:** $12M (recuperados — el explotador era un whitehat MEV bot).

**Root cause:** El upgrade del Ronin Bridge definió dos inicializadores versionados: `initializeV3` y `initializeV4`. Solo `initializeV4` fue llamado. `initializeV3` contenía la asignación crítica a `_totalOperatorWeight`. Al quedar en cero, el contrato pensaba que el 70% de firmas se alcanzaba con cero votos — cualquiera podía retirar fondos.

**Patrón de riesgo:**
```solidity
// Contrato tiene initializeV3 + initializeV4
function initializeV3() public reinitializer(3) {
    _totalOperatorWeight = computeWeight(operators);  // NUNCA LLAMADO
}
function initializeV4() public reinitializer(4) {
    // lógica de V4...
}
```

**Cómo detectarlo:**
- `slither-check-upgradeability` detecta initialize functions que existen pero no son alcanzadas desde la más derivada
- Complementar con revisión manual del script de deploy: confirmar que todas las `initializeVN` son llamadas en orden

**Referencia:** [Verichains analysis](https://cointelegraph.com/news/ronin-bridge-hack-upgrade-script-verichains) | [Halborn explainer](https://www.halborn.com/blog/post/explained-the-ronin-network-hack-august-2024)

---

## slither-check-upgradeability — Guía completa

### Sintaxis

```bash
# Check básico (implementación sola)
slither-check-upgradeability . CryptoDuelsVault

# Check implementación + proxy
slither-check-upgradeability . CryptoDuelsVault \
  --proxy-name CryptoDuelsProxy \
  --proxy-filename ./proxy/

# Check implementación + versión nueva (upgrade a V2)
slither-check-upgradeability . CryptoDuelsVault \
  --new-contract-name CryptoDuelsVaultV2

# Check completo: proxy + nueva implementación
slither-check-upgradeability . CryptoDuelsVault \
  --proxy-name CryptoDuelsProxy \
  --new-contract-name CryptoDuelsVaultV2

# JSON output
slither-check-upgradeability . CryptoDuelsVault --json upgrades.json
```

### Checks ejecutados y severidades

| Check | Severity | Qué detecta |
|-------|----------|-------------|
| `became-constant` | High | Variable cambiada a `constant` en V2 — corrompe storage layout |
| `function-id-collision` | High | Proxy e impl comparten 4-byte selector — puede hijack de llamadas |
| `function-shadowing` | High | Función del proxy shadowa la del impl |
| `order-vars-contracts` | High | Orden de variables diferente entre V1 y V2 — storage collision |
| `order-vars-proxy` | High | Orden de variables diferente entre impl y proxy |
| `variables-initialized` | High | State vars inicializadas inline — rompe patrón proxy (deben estar en `initialize`) |
| `check-initialization` | Medium | Initialize functions que existen pero nunca son alcanzadas |
| `missing-zero-check` | Low | Parámetros de inicialización sin validación de cero |

### Cuándo ejecutar en CryptoDuels

| Momento | Comando |
|---------|---------|
| Antes de cada PR que añada nueva implementación | `slither-check-upgradeability . CryptoDuelsVault --new-contract-name CryptoDuelsVaultV2` |
| Antes de deploy a Saigon testnet | mismo comando + `--json report-$(date +%Y%m%d).json` |
| Antes de deploy a mainnet Ronin | obligatorio — sin excepciones |

### Storage layout check manual

`slither-check-upgradeability` detecta reordenamiento de variables, pero NO detecta:
- Cambios de tipo en variables existentes (e.g., `uint128` → `uint256`)
- Cambios de tamaño en structs inline

Para eso, usar OpenZeppelin Upgrades Plugin (`hardhat-upgrades`) en paralelo:
```bash
npx hardhat run scripts/verify-upgrade.ts --network saigon
```

---

## Reglas de upgrade para CryptoDuels

1. **NUNCA** eliminar `_authorizeUpgrade` ni cambiar su modificador a algo menos restrictivo que `onlyOwner`
2. **NUNCA** añadir variables de estado antes de las existentes — siempre al final
3. **NUNCA** cambiar el tipo de una variable existente aunque el tamaño sea compatible
4. **SIEMPRE** llamar todos los `initializeVN` en orden en el script de deploy — verificar explícitamente
5. **SIEMPRE** correr `slither-check-upgradeability` antes de cada deploy de nueva implementación
6. Si el `__gap` se consume, reducirlo en la misma variable — no moverlo ni renombrarlo
