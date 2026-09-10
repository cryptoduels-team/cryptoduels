# Static Analysis Playbook — CryptoDuels

> Para configuracion detallada de detectors y false positives, ver skills `slither-analysis` y `aderyn-analysis`.

## Cuándo usar

Fase 2 de la auditoría. Ejecutar DESPUÉS del threat model (Fase 1).
Tiempo estimado: ~1 hora para ejecutar, ~2 horas para triaje.

## Orden de ejecución

```
1. Slither (rápido, amplio)         → ~1 min (v0.11.6: Hardhat v3, --fail-high)
2. Aderyn (rápido, segunda opinión) → ~1 min
3. Solhint (linter + security)      → ~30 sec
4. Semgrep (backend + frontend)     → ~2 min
5. pnpm audit (dependencias)        → ~30 sec
6. Medusa (parallel fuzz)           → ~5-30 min (invariantes, solo si 1-5 limpios)
7. Mythril (lento, profundo)        → ~5-20 min (solo si 1-5 limpios)
```

**Regla**: ejecutar herramientas rápidas primero (1-5) para detectar issues obvios antes de correr fuzzing.

## 1. Slither v0.11.6

> **Cambio v0.11.6** (agosto 2026): Hardhat v3 support, new detectors, FP fixes, 17-27% faster, `--fail-high` flag para CI gates. ([github.com/crytic/slither/releases/tag/0.11.6](https://github.com/crytic/slither/releases/tag/0.11.6))

### Instalación

```bash
pip install slither-analyzer
# Verificar: slither --version → 0.11.6
```

### Ejecución

```bash
cd contracts

# Scan completo con CI gate (falla si hay HIGH/CRITICAL)
slither . --hardhat-ignore-compile --fail-high

# Scan con detectors específicos (más enfocado)
slither . --detect reentrancy-eth,reentrancy-no-eth,unchecked-transfer,arbitrary-send-erc20,suicidal,uninitialized-state

# Scan con detectors específicos (más enfocado)
slither . --detect reentrancy-eth,reentrancy-no-eth,unchecked-transfer,arbitrary-send-erc20,suicidal,uninitialized-state

# Exportar a SARIF (para CI)
slither . --sarif slither-report.sarif

# Human-readable report
slither . --print human-summary
```

### Detectores críticos para CryptoDuels

| Detector | Por qué importa | Dónde buscar |
|---|---|---|
| `reentrancy-eth` | withdraw(), cancelDuel() mueven fondos | Vault |
| `reentrancy-no-eth` | ERC20 transfers (USDC) | Vault |
| `unchecked-transfer` | USDC.transfer puede fallar silenciosamente | Vault |
| `arbitrary-send-erc20` | Envío de tokens a address arbitraria | Vault |
| `suicidal` | selfdestruct (no permitido en Ronin) | Todos |
| `uninitialized-state` | Variables no inicializadas en proxy | Vault |
| `controlled-delegatecall` | UUPS upgrade seguridad | Vault |
| `locked-ether` | ETH/RON atrapado en contrato | Vault |

### False positives conocidos en CryptoDuels

| Finding | Por qué es false positive | Acción |
|---|---|---|
| `naming-convention` en proxies | UUPS genera patrones no estándar | Desactivar: `--exclude naming-convention` |
| `similar-names` en variables de test | Tests usan nombres similares a propósito | Ignorar en contexto de test |
| `reentrancy` en funciones con ReentrancyGuard | Slither no siempre detecta el guard | Verificar manualmente que el guard está presente |
| `uninitialized-state` en proxy | El estado se inicializa en `initialize()` | Verificar que initialize() cubre todas las variables |

### Interpretación de severidades

- **High (rojo):** Investigar INMEDIATAMENTE. Puede ser exploit real.
- **Medium (naranja):** Revisar en detalle. ~30% son reales, ~70% false positives.
- **Low (amarillo):** Revisar para mejores prácticas. Raramente explotables.
- **Informational:** Gas optimizations, style. Revisar si hay tiempo.

## 2. Aderyn (Cyfrin)

### Instalación

```bash
# Requiere Rust
curl -L https://raw.githubusercontent.com/Cyfrin/aderyn/dev/cyfrinup/install | bash
cyfrinup
# Verificar: aderyn --version
```

### Ejecución

```bash
cd contracts

# Reporte completo (genera report.md)
aderyn .

# Reporte JSON (para procesamiento)
aderyn . --output report.json
```

### Qué buscar en el reporte

1. **Centralization risks:** Funciones que solo el owner puede llamar. Verificar que el owner será un multisig.
2. **Missing zero-address checks:** En constructors/initializers.
3. **Unsafe ERC20 operations:** `transfer()` sin SafeERC20.
4. **Missing event emissions:** Operaciones que mueven fondos sin eventos.

### Comparar con Slither

Aderyn encuentra cosas que Slither no (y viceversa):
- Aderyn es mejor detectando riesgos de centralización
- Slither es mejor detectando reentrancy y paths de ejecución
- Si ambos reportan el mismo finding → alta probabilidad de ser real

## 3.5. Medusa v1.5.1 — parallel coverage-guided fuzzing

> Medusa v1.5.1 es complementario a Echidna v2.3.3 (ambos activos, desarrollo activo). Medusa: parallel coverage-guided fuzzing. Echidna: property testing con MCP server para AI-assisted fuzzing ([github.com/crytic/echidna/releases/tag/v2.3.3](https://github.com/crytic/echidna/releases/tag/v2.3.3)).

### Instalación

```bash
# Via Cargo (Rust)
cargo install medusa
# O: go install github.com/runtimeverification/medusa@latest
# Verificar: medusa --version → v1.5.1
```

### Ejecución

```bash
# Test contra archivo de invariante
medusa fuzz --target contracts/test/invariant/VaultInvariant.sol

# Con corpus persistente y runs específicos
medusa fuzz --target contracts/test/invariant/ --runs 10000 --depth 500

# Generar SARIF para CI
medusa fuzz --target contracts/test/invariant/ --sarif medusa-report.sarif
```

### Cheatcodes nuevos en v1.5.1

- `assert*` cheatcodes para invariantes
- Corpus clean y parallel replay
- Integración con Foundry test profile

### CI integration (GitHub Actions job snippet)

```yaml
medusa:
  runs-on: ubuntu-latest
  steps:
    - uses: actions/checkout@v4
    - uses: actions/setup-go@v5
      with: { go-version: '1.23' }
    - run: go install github.com/runtimeverification/medusa@v1.5.1
    - run: cd contracts && medusa fuzz --target contracts/test/invariant/ --test-limit 50000
```

### Interpretación

- **PASS** en ≥50K runs: invariantes resistentes a fuzzing coverage-guided
- **FAIL**: Medusa encontró counterexample — investigar y fix
- **Timeout**: configurar `--target` más específico o reducir contract scope

## 4. Solhint

### Instalación

```bash
pnpm add -D solhint solhint-plugin-security
```

### Configuración

Crear `.solhint.json` en `contracts/`:

```json
{
  "extends": "solhint:recommended",
  "plugins": ["security"],
  "rules": {
    "compiler-version": ["error", "^0.8.28"],
    "func-visibility": ["warn", { "ignoreConstructors": true }],
    "not-rely-on-time": "warn",
    "security/no-send": "error",
    "security/no-tx-origin": "error",
    "security/no-inline-assembly": "warn"
  }
}
```

### Ejecución

```bash
cd contracts
solhint 'src/**/*.sol'
```

## 5. Mythril

### Instalación

```bash
pip install mythril
# O via Docker (recomendado para consistencia):
docker pull mythril/myth
```

### Ejecución

```bash
# Análisis directo (puede ser lento)
myth analyze contracts/src/CryptoDuelsVault.sol --solv 0.8.28 --execution-timeout 300

# Via Docker
docker run -v $(pwd)/contracts:/contracts mythril/myth analyze /contracts/src/CryptoDuelsVault.sol --solv 0.8.28

# Análisis de bytecode (más rápido, menos detalle)
cd contracts && npx hardhat compile
myth analyze --bin-runtime artifacts/CryptoDuelsVault.sol/CryptoDuelsVault.json
```

### Qué busca Mythril que otros no

- **Integer overflow/underflow** en contexto de ejecución real
- **Unchecked return values** de external calls
- **State change after external call** (reentrancy por path de ejecución)
- **Arbitrary write/jump** (bytecode level)

### Interpretación

Mythril explora paths de ejecución simbólicamente. Sus findings son más precisos pero más lentos:
- Si Mythril reporta reentrancy → es casi seguro real (no es estático)
- Si reporta integer overflow → verificar si está en unchecked block
- Timeout NO significa "seguro" — puede significar "demasiado complejo para analizar"

## 6. Semgrep

### Ejecución

```bash
# Backend (OWASP Top 10 + security audit)
cd apps/worker
semgrep scan --config=p/owasp-top-ten --config=p/security-audit

# Frontend
cd apps/web
semgrep scan --config=p/owasp-top-ten --config=p/security-audit --config=p/react

# Exportar SARIF
semgrep scan --config=p/owasp-top-ten --config=p/security-audit --sarif > semgrep.sarif
```

### Reglas críticas para CryptoDuels

| Regla | Qué detecta | Dónde |
|---|---|---|
| `javascript.express.security.audit.xss` | XSS en respuestas HTTP | Worker |
| `javascript.lang.security.audit.dangerous-exec` | Command injection | Worker |
| `typescript.react.security.audit.react-dangerously-set-inner-html` | XSS en React | Frontend |
| `javascript.jwt.security.jwt-hardcode` | JWT secrets hardcodeados | Worker |
| `javascript.express.security.audit.express-open-redirect` | Open redirect | Frontend |

## 7. pnpm audit

### Ejecución

```bash
# Desde la raíz del monorepo
pnpm audit --audit-level=moderate

# Solo producción (excluye devDependencies)
pnpm audit --production --audit-level=moderate

# Detalle de un advisory específico
pnpm audit --json | jq '.advisories'
```

### Interpretación

- **Critical/High:** Fix INMEDIATO. Buscar `pnpm update <package>` o workaround.
- **Moderate:** Fix en siguiente sprint. Evaluar si el path de ataque aplica a CryptoDuels.
- **Low:** Documentar, fix cuando sea conveniente.

## Reporte consolidado

Al completar todas las herramientas, generar tabla de findings:

```markdown
# Static Analysis Report — CryptoDuels v{version}
Fecha: {fecha}

## Resumen
| Herramienta | Critical | High | Medium | Low | Info |
|---|---|---|---|---|---|
| Slither | 0 | 2 | 5 | 8 | 12 |
| Aderyn | 0 | 1 | 3 | 4 | 6 |
| Mythril | 0 | 0 | 1 | 2 | 0 |
| Semgrep | 0 | 0 | 2 | 3 | 5 |
| pnpm audit | 0 | 0 | 1 | 2 | 0 |

## Findings detallados
| # | Herramienta | Severidad | Detector | Archivo:Línea | Descripción | Real/FP | Acción |
|---|---|---|---|---|---|---|---|
| 1 | Slither | High | reentrancy-eth | Vault.sol:142 | ... | REAL | Fix PR #X |
| 2 | Slither | Medium | naming-convention | Vault.sol:10 | ... | FP | UUPS pattern |

## Siguiente paso
Proceder a Fase 3: Invariant Testing
```
