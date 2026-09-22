# deploy-ronin — material de referencia

## Hardhat 3.13.0 (Aug 12, 2026) — No-Breaking

### `--tolerance` for `--snapshot-check`

Permite drift porcentual entre gas snapshots. Útil cuando gas budgets fluctúan levemente por optimizaciones incrementales o cambios de compiler — el snapshot no falla si el drift está dentro del % configurado.

```bash
# Permitir hasta 2% de drift sobre el baseline
npx hardhat test --snapshot-check --tolerance 2

# CI: solo warning visual, no break
npx hardhat test --snapshot-check --tolerance 1
```

Ver [PR #8487](https://github.com/NomicFoundation/hardhat/pull/8487).

### `configVariable` fallback values

Ahora se puede definir valor por defecto para variables de configuracion que no esten en `.env`:

```typescript
// hardhat.config.ts — si HARDHAT_NETWORK no está definida, usa "saigon"
export default defineConfig({
  networks: {
    [process.env.HARDHAT_NETWORK || "saigon"]: { ... },
  },
});
```

Ver [PR #8453](https://github.com/NomicFoundation/hardhat/pull/8453) y [config docs](https://hardhat.org/docs/guides/configuration-variables#providing-a-default-value).

### EDR mining.interval:0 fix

`mining.interval: 0` ya no es rejected por validation EDR — value válido que deshabilita interval mining ([PR #8486](https://github.com/NomicFoundation/hardhat/pull/8486)).

### Stack traces reducidos

Stack traces de Solidity tests ahora se recogen solo a `-vvvvv`+ (antes `-vvv`+ consumía memoria excesiva en suites grandes) — [PR #8454](https://github.com/NomicFoundation/hardhat/pull/8454).

### HHE27 — Native binding load failure

Nuevo error code `HHE27` para detección de failed native binding loads en `@nomicfoundation/edr` o `@nomicfoundation/solidity-analyzer` — útil para debug de instalaciones corruptas — [PR #8490](https://github.com/NomicFoundation/hardhat/pull/8490).

---

## Hardhat 3.15.0 (Sep 7, 2026)

### Templates actualizados a Solidity 0.8.34

Los templates de `hardhat init` ahora usan Solidity 0.8.34 + forge-std 1.16.2. CryptoDuels pinna 0.8.28 — no afecta deploys existentes, pero nuevos proyectos arrancan con 0.8.34. [Release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0).

### Compilación de tests más rápida

Optimizaciones internas en EDR aceleran la compilación de tests. Relevante para CI — builds más rápidos sin cambios de configuración.

## Hardhat 3.17.0 (Sep 17, 2026)

### `gasEstimationMode` default: `noInternalOutOfGas`

`eth_estimateGas` ahora usa por defecto el modo `noInternalOutOfGas` ([PR #8501](https://github.com/NomicFoundation/hardhat/pull/8501)). Esto previene resultados de gas engañosos cuando llamadas internas se quedan sin gas — antes, `eth_estimateGas` podia devolver un valor bajo ignorando `require` dentro de llamadas anidadas.

**Impacto para CryptoDuels**:
- `eth_estimateGas` ahora **falla correctamente** cuando hay revert en llamadas internas
- Si usas `estimateGas` en scripts de deploy (por ejemplo para pre-calcular gas), el behavior es ahora más estricto — se espera que los scripts manejen el revert en vez de asumir un gas value bajo
- **No requiere cambio de configuración** — el nuevo modo es default

### Improved Ethers test perf (Hardhat 3.17.0)

Mejora de performance en suites de tests que usan `ethers` — EDR ahora usa Keccak-256 nativo en vez de la version pure-JS de Ethers ([PR #8580](https://github.com/NomicFoundation/hardhat/pull/8580)). Relevante para CI — builds de tests mas rapidos sin cambios de config.

### Cryptography deps updated to latest major (Hardhat 3.17.0)

Actualizacion de deps criptograficas a majors latest: `@noble/hashes` y `@noble/ciphers` a v2, `ethereum-cryptography` a v3, `micro-eth-signer` a v0.19 ([PR #8210](https://github.com/NomicFoundation/hardhat/pull/8210)). No afecta deploys existentes — solo internal crypto.

### Other fixes (Hardhat 3.17.0)

- Config vars ya no se imprimen en error messages ([PR #8596](https://github.com/NomicFoundation/hardhat/pull/8596)) — mejora security al evitar leak de env vars en stack traces
- Error de HD key derivation ahora solo muestra la derivation path ([PR #8596](https://github.com/NomicFoundation/hardhat/pull/8596)) — UX improvement para debug de derivacion
- EDR v0.20.0 upgrade ([PR #8594](https://github.com/NomicFoundation/hardhat/pull/8594))

Ver [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.17.0).

---

## Hardhat 3.16.0 (Sep 7, 2026)

### Plugin opt-in `hardhat-slang-solx`

Nuevo plugin experimental que usa Slang (Solidity compiler written in Rust) como alternativa a solc. Opt-in — no afecta config existente. [Release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0).

> **Nota para CryptoDuels**: solx es experimental. Mantener solc 0.8.28 como compiler principal. Evaluar solx cuando esté GA para posibles speedups en compilación.

## rocketh 0.21.0 / hardhat-deploy 2.0.26 (Ago 30, 2026)

### `fork run` rechaza `--reset` (ADR 014)

`--reset` ahora lanza error explícito en fork runs. Propósito: prevenir borrado accidental de deployment records en forks de Saigon/mainnet. [ADR 014](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0).

**Impacto para CryptoDuels**: si usas `HARDHAT_FORK` para testing de deploys contra Saigon fork, migrar a flag `--is-fork` en vez de `--reset`.

```bash
# Antes (RECHAZADO en rocketh 0.21.0)
npx hardhat deploy --network hardhat --reset

# Después
npx hardhat deploy --network hardhat --is-fork
```

### `env.capturedTransactions`

Historial de transacciones por run disponible en `env.capturedTransactions`. Útil para debug de deploys — ver qué txs se enviaron, en qué orden, y sus hashes. [rocketh 0.21.0 release](https://github.com/wighawag/rocketh/releases/tag/rocketh%400.21.0).

### unknown-signer prompt: hash re-paste

El prompt de unknown-signer ahora acepta re-paste del hash para confirmación. Flujo de deploy más smooth cuando el deployer address no coincide con el expected signer.

## Soft Launch Strategy & TDS

Plan de lanzamiento mainnet con TVL cap progresivo (10k → 50k → ilimitado), activación de tiers escalonada, y registro Trusted Domain System.

**TDS resumen**: submit PR a [axieinfinity/ronin-ecosystem-projects](https://github.com/axieinfinity/ronin-ecosystem-projects). Sin TDS, Ronin Wallet muestra **Unknown badge** (amarillo, disuade usuarios). Con TDS aprobado → **"Mavis' Friends" badge** (verde). Adicionalmente, Ronin Wallet usa **Blockaid dApp scanning** para detectar contratos maliciosos — CryptoDuels debe pasar este scan automáticamente. Tiempo de aprobación: **1–2 semanas**.

> **Proof of Distribution** (nuevo en Ronin post-L2): Sky Mavis lanzo el sistema Proof of Distribution para registar builders y proyectos directamente en Ronin, sin intermediarios. Ver [Proof of Distribution docs](https://docs.roninchain.com/proof-of-distribution/). Complementa el TDS — puedes activar tu perfil de builder on-chain mientras el TDS se aprueba.

> **Carga [references/launch-strategy.md](references/launch-strategy.md) cuando estés en T-2/T-4 semanas pre-launch mainnet.** Para deploys regulares testnet/dev, NO es relevante.

## Rollback Strategy

UUPS proxies son **upgradeable, NO downgradeable instantáneamente**. Hay 3 niveles según severidad:

### Nivel 1 — Pause (Emergencia <5 min)

```bash
# Bug crítico detectado — pausar nuevas operaciones inmediatamente
npx hardhat run scripts/emergency/pause.ts --network ronin
```

`pause()` bloquea `deposit()`, `createDuel()`. **`withdraw()` y `cancelDuel()` NUNCA se pausan** (AGENTS.md). Players pueden retirar fondos siempre.

### Nivel 2 — Hotfix Upgrade (1-4 horas)

Deploy V2 con el fix; UUPS proxy mantiene state, solo cambia implementation. Multisig propone+ejecuta `upgradeToAndCall()` en mainnet (deployer-only en Saigon).

```bash
# 1. Implementación V2 desplegada (storage layout compatible)
npx hardhat deploy --network ronin --tags CryptoDuelsVaultV2 --gasprice 21000000000

# 2. Multisig ejecuta upgradeToAndCall(newImpl, "") via Gnosis Safe
# 3. Verificar: vault.implementation() === newImpl

# 4. Re-verify Sourcify (proxy address sin cambios, implementación nueva)
pnpm rocketh-verify -e ronin sourcify --endpoint https://sourcify.roninchain.com/server
```

### Nivel 3 — Migración fondos (último recurso)

Si V2 hotfix NO es posible (storage incompatible, bug en initialize, etc.):

1. `pause()` el Vault original
2. Deploy NUEVO Vault con state limpio
3. Owner llama función custom `emergencyWithdrawAll(newVault)` que transfiere balances player-by-player al nuevo Vault
4. Update `addresses.ts` con nuevo address
5. Frontend/worker apunta al nuevo Vault

**Esto requiere**: función `emergencyWithdrawAll(address)` con `onlyOwner` + `whenPaused` + emit eventos. **Diseñarla DESDE V1**, no se puede agregar post-bug sin upgrade primero.

### Pre-deploy: simular rollback

Antes de mainnet, simular en Saigon:
```bash
# 1. Deploy V1
# 2. Simular bug → pause
# 3. Deploy V2 con fix → upgrade
# 4. Verificar state preservado, balances intactos
# 5. Tests de upgrade en `solidity-testing` skill
```

## Anti-Patterns

| Anti-Pattern | Correct Approach |
|-------------|-----------------|
| Deploy without running tests | Tests + coverage + Slither BEFORE every deploy |
| Commit `.env` to git | `.env` in `.gitignore`, use CI secrets for automation |
| Hardcode gas price in hardhat.config | Use `--gasprice` CLI flag or EIP-1559 dynamic |
| Set fee addresses without triple-checking | RON + Treasury are **IMMUTABLE** — verify 3 times minimum |
| Deploy mainnet without Saigon first | ALWAYS testnet deploy → verify → then mainnet |
| Store deployer key in plaintext (production) | Hardware wallet or KMS for mainnet |
| Skip committing `deployments/` | Artifacts are required for future upgrades |
| Ignorar post-hardfork checklist | VRF addresses, RPC, polling intervals — verificar TODO antes del primer mainnet deploy |
| Run post-deploy scripts on wrong network | Always verify `--network` flag matches intent |
| Transfer ownership before health check | Full health check + functional test BEFORE ownership transfer |
| Olvidar sync `addresses.ts` post-deploy | Frontend/worker rompen en runtime con `'0x'` address. Ver [Address Drift Sync](#address-drift-sync) |
| Hardcodear gas en 21 gwei post-L2 | Usar `provider.getFeeData()` o Gas Suggestion API — base_fee es dinámico |
| Seguir usando Skynet RPC en producción | **SUNSET** — migrar a provider externo antes del primer mainnet deploy |
| `eth_getLogs` spanning block 55,577,490 | Split historical queries en mainnet (igual que Saigon en 45,528,550) |

## Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| [references/env-setup.md](references/env-setup.md) | Complete .env structure, key management, RPC config | Initial setup |
| [references/l2-migration-prep.md](references/l2-migration-prep.md) | OP Stack timeline, gas changes, migration checklist | Pre/post 12mayo2026 mainnet hardfork |
| [references/launch-strategy.md](references/launch-strategy.md) | Soft launch (TVL cap, tier activation), TDS registration, post-L2 considerations | T-2/T-4 semanas pre-launch mainnet |
| `solidity-ronin/SKILL.md` | Deploy scripts, hardhat.config, contract patterns | Writing deploy scripts |
| `solidity-ronin/references/uups-hardhat-deploy.md` | hardhat-deploy UUPS pattern, upgrade scripts | Deploy and upgrade scripts |
| `solidity-testing/SKILL.md` | Pre-deploy tests, coverage, gas reporting | Before any deploy |
| `defi-security/SKILL.md` | Slither, audit checklist, security review | Before mainnet deploy |
| `docs/product/RONIN.md` | Addresses, RPCs, ecosystem info | General reference |
| `docs/product/ECONOMY.md` | Tier amounts, fee BPS, distribution | Configuring tiers |

## Deployment Log

Append-only log en `scripts/deployments.log` (formato: `TIMESTAMP | NETWORK | CONTRACT | ADDRESS | TX_HASH`). Pre-deploy: leer para evitar re-deploys. Post-deploy: registrar con `scripts/log-deployment.sh <network> <contract> <address> <txHash>`.
