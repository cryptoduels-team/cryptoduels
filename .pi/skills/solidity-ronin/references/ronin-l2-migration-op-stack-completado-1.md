# solidity-ronin — reference material

## Ronin L2 Migration (OP Stack) — COMPLETADO 12 mayo 2026

Ronin migró de sidechain a Ethereum L2 con **OP Stack de Optimism**. **Hardfork ejecutado: 12 mayo 2026, block #55,577,490, ~10h downtime. Ronin es ahora Ethereum L2.** RON sigue como gas token (custom gas token de OP Stack). DA via EigenDA. Block times: **100–200ms** (vs 3s anteriores).

**Cambios económicos ya activos**:
- **Inflación RON: >20% → <1%** (Proof of Distribution — recompensas a builders activos según gas generado, TVL, mindshare).
- **Marketplace fee 0.5% → 1.25%** al Treasury. Sequencer profits también al Treasury.
- **CREATE2 factory canónico (`0x4e59b...`) ya disponible** — blacklist levantado.
- **Block time 3s → 100–200ms** — si tu contrato usa `block.number` para timing (e.g. `CancelTooEarly`), recalibra AHORA: 100 blocks = ~10–20s (antes ~5min). Migra a `block.timestamp` para ventanas semánticas.

### New OP Stack Predeploys (disponibles post-hardfork)

| Predeploy | Address | Uso |
|-----------|---------|-----|
| `GasPriceOracle` | `0x420000000000000000000000000000000000000F` | Estimar L1 data fee on-chain (`getL1Fee(bytes)`) |
| `L1Block` | `0x4200000000000000000000000000000000000015` | Leer contexto L1 (base fee, blob base fee, timestamp) |
| `L2CrossDomainMessenger` | — | Mensajería L1↔L2 (bridge) |

### New Gas Model: Dual-Fee Structure

Post-migration, every transaction pays **two fees**:

| Component | Description | Impact |
|-----------|-------------|--------|
| **L2 execution fee** | Same EVM opcodes, EIP-1559 on L2. Base fee will drop from 20 gwei floor to micro-gwei range. | Execution gets **cheaper** |
| **L1 data fee** (NEW) | Cost to post tx data to Ethereum via EigenDA. Driven by tx calldata/bytecode size × L1 base fee. | Adds **variable cost** based on L1 congestion |

The L1 data fee can be **90–99% of total cost** during L1 congestion. Post-migration, **optimize calldata size over opcode gas**.

**On-chain estimation** available via OP Stack predeploy `GasPriceOracle` at `0x420000000000000000000000000000000000000F`.

### VRF Impact (post-hardfork)

Ronin VRF es nativo (no OP Stack predeploy) — Sky Mavis lo migró con el hardfork.

| Estado | Detail | Acción |
|--------|--------|--------|
| ✅ Coordinator address sin cambio | Verificado post-hardfork: `0x16a62a921e7fec5bf867ff5c805b662db757b778` (mainnet) | Ninguna |
| ⚠️ `gasPriceToFulfill` inválido | `basefee*2+20gwei` asumía floor 20gwei de sidechain; L2 basefee es micro-gwei | **Recalibrar NOW** — hacer configurable via admin setter |
| ⚠️ `callbackGasLimit` pendiente de validar | L2 gas pricing cambia; 500k puede ser excesivo/insuficiente | Monitorear post-deploy; hacer configurable |
| ⚠️ `msg.value` for VRF fee | Fee formula puede cambiar con nuevo gas model L2 | Monitor docs.roninchain.com para VRF pricing actualizado |
| ✅ `block.number` semantics | Bloques 100–200ms; callback VRF es más rápido | Audit lógica de timeout (e.g., `CancelTooEarly`) si usa block deltas |

### Contract Compatibility (post-hardfork)

**Confirmado compatible:** All Solidity opcodes, OZ contracts, UUPS proxy, `hardhat-deploy`, USDC (ERC-20 address sin cambio), custom errors/events, `TSTORE`/`TLOAD`.

**Estado post-migración:**
- ✅ VRF Coordinator address — sin cambio (verificado)
- ✅ Chain ID mainnet — sigue siendo `2020` (confirmado, no cambió)
- ⚠️ `block.basefee` — retorna L2-only base fee, NO incluye L1 data component
- ✅ Gas price floor 20 gwei — eliminado (L2 basefee micro-gwei)
- ⚠️ RPC endpoints — verificar con docs.roninchain.com (pueden haber cambiado)
- ⚠️ Sourcify endpoint — re-verificar; puede haber cambiado post-migración
- ✅ EIP-712 `DOMAIN_SEPARATOR` — Chain ID `2020` sin cambio, no afecta

### Deploy Strategy (post-hardfork, eres aquí)

1. **NOW — primera prioridad**: Verificar que los contratos responden en la nueva L2. VRF coordinator y USDC confirmados sin cambio de address.
2. **NOW**: Recalibrar `gasPriceToFulfill` para VRF — basefee L2 es micro-gwei, el formula `basefee*2+20gwei` da valores erráticos. Hacer el parámetro configurable y ajustar.
3. **NOW**: Auditar toda lógica con `block.number` para timing — bloques ahora 100–200ms. Migrar a `block.timestamp`.
4. **Próximos días**: Re-verificar contratos en Sourcify (endpoint puede haber cambiado). Actualizar RPC endpoints en backend/frontend.
5. **Ongoing**: Monitorear L1 data fee — puede ser 90–99% del costo total tx durante congestion Ethereum. Usar `GasPriceOracle` predeploy en `0x420000000000000000000000000000000000000F` para estimación on-chain.
6. **Si necesitas UUPS upgrade**: Documentar storage layout antes. Deploy implementación nueva. Llamar `upgradeToAndCall` desde Gnosis Safe.

> **Proof of Distribution**: Post-hardfork, builders activos (contratos con gas generado, TVL, mindshare) reciben recompensas RON automáticas. Registrar CryptoDuels en el sistema de builder rewards en Ronin cuando esté live. Ver `app.roninchain.com/verified-contracts` para verificar contratos on-chain.

> **Deep dive**: See [references/ronin-l2-migration.md](references/ronin-l2-migration.md)

## Reference Map

| File | When to read |
|------|-------------|
| [references/uups-hardhat-deploy.md](references/uups-hardhat-deploy.md) | Writing deploy scripts, configuring UUPS proxy, upgrading contracts |
| [references/vrf-integration.md](references/vrf-integration.md) | Implementing VRF request/callback, estimating VRF costs, debugging VRF |
| [references/gas-optimization.md](references/gas-optimization.md) | Optimizing storage layout, reducing gas in hot paths |
| [references/testing-patterns.md](references/testing-patterns.md) | Writing tests, mocking VRF, test structure, fixtures |
| [references/ronin-l2-migration.md](references/ronin-l2-migration.md) | L2 migration compatibility, gas model changes, VRF post-migration, deploy strategy |

## Project Docs (source of truth)

| Doc | Content |
|-----|---------|
| `docs/product/SPEC.md` | Full contract spec, functions, structs, events |
| `docs/product/RONIN.md` | Ronin ecosystem, addresses, SDKs, RPC, guidelines |
| `docs/product/SECURITY.md` | Invariants, edge cases, audit checklist |
| `docs/product/ECONOMY.md` | Tiers, fee formula, distribution |
| `docs/product/GAMES.md` | Game resolution logic, plugin system |

**Always read the relevant doc BEFORE implementing.** Docs are the source of truth.
