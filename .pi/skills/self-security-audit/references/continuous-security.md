# Continuous Security — CryptoDuels

> Para reglas GGA de CI, ver `blockchain-game-security`. Para multisig owner operations, ver `gnosis-safe-multisig`.

## Cuándo usar

Fase 6 de la auditoría. Configurar DESPUÉS de completar fases 1-5.
También usar como referencia para mantenimiento trimestral.

## 1. GitHub Actions Security Pipeline

6 jobs independientes, ~15 min total por push (~5 min sin Medusa). Dentro del free tier (2,000 min/mes).

```yaml
# .github/workflows/security.yml
name: Security Pipeline
on: [push, pull_request]
jobs:
  # Job 1: Dependency audit (rápido, bloquea PRs)
  deps:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - run: pnpm audit --audit-level=moderate

  # Job 2: Semgrep SAST (backend + frontend + smart contracts)
  semgrep:
    runs-on: ubuntu-latest
    container: semgrep/semgrep
    steps:
      - uses: actions/checkout@v4
      - run: semgrep scan --config=p/owasp-top-ten --config=p/security-audit --config=p/smart-contracts --config=p/ai-security --sarif > semgrep.sarif
      - uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: semgrep.sarif

  # Job 3: Slither (contratos, con --fail-high para CI gate)
  slither:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: crytic/slither-action@v0.4.0
        with:
          target: contracts/
          fail_high: true
          sarif: slither.sarif
      - uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: slither.sarif

  # Job 4: Foundry tests + invariants + gas + corpus
  foundry:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          submodules: recursive
      - uses: foundry-rs/foundry-toolchain@v1
      - run: cd contracts && forge test --gas-report --fuzz-corpus-dir corpus/

  # Job 4.5: Medusa parallel fuzzing (invariant tests only, slow)
  medusa:
    if: github.event_name != 'pull_request' # Solo en push directo (evita duplicado en PRs)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with: { go-version: '1.23' }
      - run: go install github.com/runtimeverification/medusa@v1.5.1
      - run: cd contracts && medusa fuzz --target contracts/test/invariant/ --test-limit 50000

  # Job 5: Hardhat tests
  hardhat:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: cd contracts && npx hardhat test

  # Job 6: TruffleHog deep scan (solo PRs a main)
  trufflehog:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: trufflesecurity/trufflehog@main
        with:
          extra_args: --only-verified
```

### Pre-commit hooks

Agregar a `.husky/pre-commit` o ejecutar manualmente:

```bash
# Secret scanning (rápido, ~1s)
trufflehog git file://. --since-commit HEAD~1 --only-verified

# Solidity linting
cd contracts && solhint 'src/**/*.sol'

# General linting
pnpm run lint
```

## 2. OpenZeppelin Monitor (on-chain)

OpenZeppelin está sunseteando Defender y open-sourcing Monitor y Relayer. Monitor es configurable con cualquier cadena EVM (incluye Ronin).

### Setup

```bash
# Clonar e instalar
git clone https://github.com/openzeppelin/monitor.git
cd monitor
# Configurar con Ronin RPC endpoint
```

### Eventos a monitorear

| Evento | Severidad | Acción al detectar |
|---|---|---|
| `OwnershipTransferred` | CRÍTICO | Alerta inmediata Discord + Telegram |
| `Upgraded` (proxy) | CRÍTICO | Verificar que fue intencional |
| `Paused` / `Unpaused` | ALTO | Verificar que fue intencional |
| `OperatorChanged` | ALTO | Verificar rotación planificada |
| `DuelResolved` con amount > 95th percentile | MEDIO | Monitorear anomalías |
| `Deposited` / `Withdrawn` con amount > threshold | MEDIO | Tracking de operaciones grandes |
| USDC `Blacklisted` event | ALTO | Verificar si afecta jugadores activos |

### Alertas

Configurar webhooks a:
- **Discord** — canal #security-alerts (read-only para el team)
- **Telegram** — bot personal del developer
- **PagerDuty/Opsgenie** — para P0 (fondos en riesgo), si presupuesto lo permite

## 3. Accounting Invariant Monitor (custom)

Script que corre cada N bloques verificando la invariante de solvencia.

```typescript
// monitoring/accounting-invariant.ts
import { createPublicClient, http, formatUnits } from 'viem';
import { ronin } from 'viem/chains';

const CHECK_INTERVAL_BLOCKS = 100; // ~5 min en Ronin (3s/block)

async function checkAccountingInvariant() {
  const client = createPublicClient({
    chain: ronin,
    transport: http(process.env.RONIN_RPC_URL),
  });

  // Leer estado on-chain
  const vaultBalance = await client.readContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [VAULT_ADDRESS],
  });

  const totalPlayerBalances = await client.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'totalPlayerBalances',
  });

  const totalActiveEscrows = await client.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'totalActiveEscrows',
  });

  const accumulatedFees = await client.readContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'accumulatedFees',
  });

  // Verificar invariante
  const expected = totalPlayerBalances + totalActiveEscrows + accumulatedFees;

  if (vaultBalance !== expected) {
    const diff = vaultBalance - expected;
    console.error('ACCOUNTING INVARIANT BROKEN', {
      vaultBalance: formatUnits(vaultBalance, 6),
      expected: formatUnits(expected, 6),
      diff: formatUnits(diff, 6),
      timestamp: new Date().toISOString(),
    });

    // ALERTA CRÍTICA
    await sendAlert('P0', 'ACCOUNTING INVARIANT BROKEN', {
      vaultBalance,
      expected,
      diff,
    });

    // Auto-pause si la diferencia es > threshold
    if (Math.abs(Number(diff)) > CRITICAL_THRESHOLD) {
      await pauseVault();
    }
  } else {
    console.log('Accounting OK', {
      balance: formatUnits(vaultBalance, 6),
      timestamp: new Date().toISOString(),
    });
  }
}
```

### Deployment

Correr como cron job en Railway o como proceso separado:
- Cada 100 bloques (~5 min) en producción
- Alertar si la diferencia supera 0.01 USDC (rounding tolerance)
- Auto-pause vault si diferencia > 10 USDC

## 4. Immunefi Bug Bounty Program

### Cuándo lanzar

Post-MVP, antes de mainnet launch. Idealmente 2-4 semanas antes de abrir a público general.

### Setup en Immunefi

1. Crear cuenta en https://immunefi.com/
2. Registrar proyecto CryptoDuels
3. Definir scope y rewards
4. Onboarding ~5 días hábiles
5. Publicar programa

### Scope

**En scope:**
- Smart contracts: CryptoDuelsVault, GameResolvers, deploy scripts
- Backend worker: WebSocket server, SIWE auth, matchmaking, operator transactions
- Frontend: XSS, CSRF, open redirect, CSP bypass

**Fuera de scope:**
- Third-party services (Ronin RPC, VRF, USDC)
- Social engineering
- Physical security
- DDoS (solo si causa pérdida de fondos)
- Issues ya documentados en `docs/product/SECURITY.md`

### Tabla de rewards

| Severidad | Reward range | Criterio |
|---|---|---|
| **Critical** | $5,000 - $50,000 | Pérdida directa de fondos, bypass de auth principal |
| **High** | $1,000 - $5,000 | Lógica de negocio rota, DoS permanente, escalación de privilegios |
| **Medium** | $500 - $1,000 | Information disclosure, DoS temporal, bypass de rate limiting |
| **Low** | $100 - $500 | Best practice violation con impacto demostrable |

El reward máximo (10% de fondos afectados, max $50K) aplica solo si el bug permite drain directo.

### Proceso de respuesta

```
1. Reporte recibido via Immunefi
2. Acknowledge < 24h
3. Triage + reproducción < 48h
4. Fix + test en Saigon < 1 semana (Critical: 24h)
5. Deploy fix a mainnet
6. Pagar reward
7. Disclosure coordinada (90 días o cuando fix esté live)
```

## 5. Incident Response Plan

### Pre-requisitos (configurar ANTES de que ocurra)

- [ ] Wallet con RON para gas de emergencia (pause, setOperator)
- [ ] Script de pausa listo y testeado en Saigon
- [ ] Canal Discord #security-alerts configurado
- [ ] Bot Telegram para alertas P0
- [ ] Runbook impreso / guardado offline (no depender de internet para P0)
- [ ] Contacto de seguridad de Sky Mavis / Ronin para emergencias

### Runbook P0 — Fondos en riesgo

```
PASO 1: PAUSAR (< 1 minuto)
  Opción A: Via script
    npx hardhat --network ronin pause
  Opción B: Via Sourcify
    Ir a app.roninchain.com/address/{vault} → Write → pause()
  Opción C: Via Safe multisig (si ownership transferido)
    Proponer + confirmar + ejecutar pause()

PASO 2: DETENER WORKER (< 1 minuto)
  Railway dashboard → Service → Stop
  Esto desconecta todos los jugadores inmediatamente

PASO 3: VERIFICAR INVARIANTE (< 5 minutos)
  node monitoring/accounting-invariant.ts
  Comparar balance on-chain vs accounting interno
  Documentar: cuánto falta / sobra

PASO 4: COMUNICAR (< 10 minutos)
  Discord: "Operaciones pausadas por investigación de seguridad.
           Fondos están seguros. Actualizaremos en 1 hora."
  NO revelar detalles del exploit
  NO especular sobre el impacto

PASO 5: INVESTIGAR (1-4 horas)
  - Revisar logs del worker (Railway → Logs)
  - Revisar txs recientes del operator en explorer
  - Identificar la tx problemática
  - Determinar root cause
  - Evaluar impacto total

PASO 6: REMEDIAR (variable)
  - Escribir fix
  - Agregar test que reproduzca el bug
  - Deploy a Saigon + test exhaustivo
  - Deploy a mainnet
  - Unpause vault
  - Restart worker

PASO 7: POST-MORTEM (< 24 horas post-fix)
  - Documentar: timeline, root cause, impacto, fix
  - Actualizar threat model (docs/product/SECURITY.md)
  - Agregar test que hubiera detectado el issue
  - Comunicar post-mortem público (si afectó usuarios)
  - engram save en engram con topic_key: bugfix/incident-{date}
```

### Runbook P1 — Operator key comprometida

```
PASO 1: ROTAR KEY (< 5 minutos)
  - Generar nueva key
  - Llamar setOperator(newOperatorAddress) desde owner
  - Actualizar env var en Railway
  - Restart worker

PASO 2: PAUSAR MATCHMAKING (< 1 minuto)
  - Railway: set MATCHMAKING_PAUSED=true
  - O pausar via admin WS message

PASO 3: AUDITAR TXS RECIENTES (< 1 hora)
  - Revisar todas las txs del operator antiguo
  - Identificar txs sospechosas
  - Calcular fondos afectados (si hay)

PASO 4: COMUNICAR + RESUMIR
  - Si no hubo daño: comunicar que key fue rotada preventivamente
  - Si hubo daño: escalar a P0
```

## 6. Calendario de seguridad

| Frecuencia | Acción |
|---|---|
| **Cada push** | CI pipeline (6 jobs automáticos) |
| **Cada 100 bloques** | Accounting invariant check |
| **Semanal** | Revisar alertas del Monitor, pnpm audit |
| **Mensual** | Actualizar dependencias, revisar nuevas CVEs |
| **Trimestral** | Auto-auditoría completa (6 fases), actualizar threat model |
| **Pre-mainnet** | Auditoría completa obligatoria |
| **Post-upgrade** | Verificar storage layout, re-run invariant tests |

## 7. Métricas de seguridad a trackear

| Métrica | Target | Cómo medir |
|---|---|---|
| Accounting invariant pass rate | 100% | Monitor custom |
| VRF callback time p95 | < 30s | Worker metrics |
| Failed auth attempts / hour | < 100 (alertar si >1000) | Worker logs |
| Slither findings unresolved | 0 Critical/High | CI pipeline |
| Dependency CVEs unpatched | 0 Critical, < 3 High | pnpm audit |
| Time to respond to bug bounty | < 24h acknowledge | Immunefi dashboard |
| Operator tx success rate | > 99.5% | Worker metrics |
