# commit-reveal-games — material de referencia

## 5. Frontend — Máquina de Estado UX

### 5a. Animaciones de Revelación (Motion 13.x)

> **Motion 13.0.x** (actual 13.0.x, última stable 13.1.0). CryptoDuels no usa `@emotion/is-prop-valid` —
> su eliminación en 13.0.0 no impacta (Tailwind v4 no usa Emotion).
> **Verificado:** 2026-08-18.

```tsx
'use client';
import { motion, motionValue, AnimatePresence } from "motion/react";
import { HandFist, HandRaised, HandScissors } from "@phosphor-icons/react";

const CHOICE_ICONS = [HandFist, HandRaised, HandScissors];

// Card flip animation — hardware accelerated SVG (Motion 13.0.0+)
export function RevealCard({ choice }: { choice: number }) {
  const Icon = CHOICE_ICONS[choice];
  return (
    <motion.div
      className="relative w-24 h-24"
      animate={{ rotateY: 360 }}
      transition={{ duration: 1.5, ease: "easeOut" }}
    >
      {/* SVG animado con GPU accel (13.0.0+) */}
      <Icon size={96} weight="fill" />
    </motion.div>
  );
}
```

### Reglas Motion 13.x para juegos CryptoDuels

| Feature | Estado | Aplicación en commit-reveal |
|---------|--------|----------------------------|
| `motion/react` entrypoint | 12.09+ | **OBLIGATORIO** — Server Components. Importar desde `motion/react`, NUNCA `framer-motion` |
| SVG hardware acceleration | 13.0.0+ | **CRITICO** — `motion.div` para contenedores, SVG nativo usa GPU accel |
| AnimatePresence safe reduce | 13.0.0+ | **OPTIMIZAR** — nodos marcados safe reduce DOM automatically tras exit animation |
| `animateView` stable | 12.41+ | Opcional — alternativa a `AnimatePresence` para view transitions. No usar hasta consolidar |
| `skipAnimations` en `MotionConfig` | 12.30+ | **ACcesibilidad** — envolver app con `skipAnimations={reducedMotion === 'reduce'}` |

### `skipAnimations` para accesibilidad (WCAG 2.2)

```tsx
import { MotionConfig } from "motion/react";
import { useReducedMotion } from "motion/react";

export function App({ children }: { children: React.ReactNode }) {
  const prefersReducedMotion = useReducedMotion();
  return (
    <MotionConfig transition={{ duration: prefersReducedMotion ? 0 : undefined }}>
      {children}
    </MotionConfig>
  );
}
```

### AnimatePresence de-interleave (Motion 13.0.0+)

Para reveal sequences con múltiples nodes (ej. "esperando oponente" → "oponente revealed" → "resultado"):

```tsx
import { AnimatePresence, motion } from "motion/react";

export function StatusMessage({ status }: { status: "waiting" | "revealed" | "result" }) {
  return (
    <AnimatePresence mode="popLayout">
      {/* mode="popLayout" = de-interleave (13.0.0+) */}
      {status === "waiting" && (
        <motion.div
          key="waiting"
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.3 }}
        >
          Esperando oponente...
        </motion.div>
      )}
      {status === "revealed" && (
        <motion.div
          key="revealed"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, ease: "backOut" }}
        >
          Oponente reveló 🎉
        </motion.div>
      )}
    </AnimatePresence>
  );
}
```

### Lo que NO se usa (y por qué)

| Feature Motion 13.x | Relevant | Razón |
|---------------------|----------|-------|
| `arc()` motion (12.40+) | No | Solo para motion a lo largo de arco — no aplica a card flip o reveal |
| `backgroundColor` accel (12.43+) | No | CryptoDuels usa tokens CSS, no colores inline animados |
| `animateView` (12.41+) | No | View transitions — no compatible con our AnimatePresence pattern para reveal |
| `staggerChildren/staggerDirection` | No | **DEPRECATED** en 12.22.0 — no usar (ya no estaba en nuestro código) |

---

### 5b. Máquina de Estado UX

```typescript
type CommitRevealPhase =
  | "selecting"        // jugador elige opción
  | "committing"       // tx commit en vuelo
  | "waiting-opponent" // mi commit confirmado, esperando al oponente
  | "revealing"        // ambos committearon — revelar ahora
  | "waiting-result"   // reveal enviado, esperando resolución
  | "resolved";

// Countdown: blocksRemaining proviene del evento BothCommitted.
// IMPORTANTE: leer el block time real del entorno, NO hardcodear.
// Ronin pre-L2: 3s. Ronin post-L2 (Q2 2026): ~0.15s. Diferencia 20x.
const BLOCK_TIME_MS = Number(process.env.NEXT_PUBLIC_RONIN_BLOCK_TIME_MS ?? 150);
const secondsRemaining = Math.ceil((blocksRemaining * BLOCK_TIME_MS) / 1000);
```

**Generación y persistencia del salt:**

```typescript
// apps/web/src/games/rock-paper-scissors/commit.ts
import { keccak256, encodePacked } from "viem";

export function generateSalt(): `0x${string}` {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return ("0x" + Array.from(bytes).map(b => b.toString(16).padStart(2, "0")).join("")) as `0x${string}`;
}

export function buildCommitment(
  player: `0x${string}`,    // CRITICO: msg.sender on-chain. Sin esto, el commitment es portable.
  duelId: bigint,
  choice: number,
  salt: `0x${string}`,
): `0x${string}` {
  return keccak256(
    encodePacked(["address", "uint256", "uint8", "bytes32"], [player, duelId, choice, salt]),
  );
}

// Salt persiste en localStorage entre commit y reveal; limpiar tras resolución
export const saveSalt = (duelId: string, salt: string) => localStorage.setItem(`cr-salt-${duelId}`, salt);
export const loadSalt = (duelId: string): string | null => localStorage.getItem(`cr-salt-${duelId}`);
export const clearSalt = (duelId: string) => localStorage.removeItem(`cr-salt-${duelId}`);
```

> Cross-ref: `frontend-web3` para escritura on-chain con Wagmi v2.

---

## 6. Extensión GamePlugin

`interpretResult(seed: bigint)` no aplica a commit-reveal (no hay seed VRF). Nueva interfaz:

```typescript
// apps/web/src/games/types.ts — agrega junto a GamePlugin existente

interface CommitRevealPlugin extends Omit<GamePlugin, "interpretResult"> {
  type: "commit-reveal";
  ChoiceSelector: React.ComponentType<ChoiceSelectorProps>;
  RevealAnimation: React.ComponentType<RevealAnimationProps>;
  // Debe producir resultados idénticos a CommitRevealResolver._resolve()
  determineWinner: (choice1: number, choice2: number) => 1 | 2 | "tie";
  choiceLabels: string[]; // ["Rock", "Paper", "Scissors"]
}

interface ChoiceSelectorProps {
  onSelect: (choice: number) => void;
  disabled: boolean; // true mientras tx de commit está en vuelo
}

interface RevealAnimationProps {
  myChoice: number; opponentChoice: number;
  winner: 1 | 2 | "tie"; isPlayer1: boolean; onComplete: () => void;
}
```

---

## 7a. Solidity 0.8.x — Version Compatibility Chain

> **Estado:** Proyecto pin en 0.8.28 (pragmática conservative). Verificado 2026-08-04.
> OZ v5.7.0 stable (2026-07-29) incluye ERC1967Proxy mandate initialization — CRITICO para deploy.

| Versión | Release | Relevancia CryptoDuels |
|---------|---------|------------------------|
| **0.8.28** | 2024-04 | **PROYECTO PIN** — versión objetivo |
| **0.8.34** | 2026-02-18 | Bugfix critical Yul IR: transient+persistent storage variable clearing. Si alguna vez subimos, CRITICO. [Fuente](https://github.com/argotorg/solidity/releases/tag/v0.8.34) |
| **0.8.35** | 2026-04-29 | `erc7201` builtin (namespace-safe storage hash, alternativo a `bytes32(uint256(keccak192(...)))`). 0.9.0 keyword reservations (`at`, `error`, `layout`, `leave`, `super`, `this`, `transient`). No afecta nuestro código actual. [Fuente](https://github.com/argotorg/solidity/releases/tag/v0.8.35) |
| **0.8.36** | 2026-07-09 | Default EVM changed: 0.8.31+ = `osaka`. 0.8.36 agrega experimental `amsterdam`. **OBLIGATORIO pin EVM version en hardhat.config.** [Fuente](https://github.com/argotorg/solidity/releases/tag/v0.8.36) |

| Herramienta | Version | Release | Relevancia CryptoDuels |
|-------------|---------|---------|------------------------|
| **OpenZeppelin** | **5.7.0** | 2026-07-29 | **BREAKING**: ERC1967Proxy mandate initialization. Create3, ERC1967Clones, RateLimiter ahora stable. EIP712 ShortString ≤31 bytes. InteroperableAddress overflow fix. [Fuente](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0) |
| OpenZeppelin | 5.6.1 | 2026-02-27 | Patch seguridad: InteroperableAddress overflow. Reemplazado por v5.7.0. [Fuente](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.6.1) |
| OpenZeppelin | 5.7-rc.0 | 2026-07-15 | Pre-release (ya estable en v5.7.0). |
| **Hardhat** | **3.16.0** | 2026-09-07 | Plugin `hardhat-slang-solx` (backend compilador Solidity alternativo, experimental opt-in). Sin breaking. [Fuente](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0) |
| Hardhat | 3.15.0 | 2026-08-27 | Compilacion Solidity tests mas rapida (parsing inline a Rust), templates suben a Solidity 0.8.34 + forge-std 1.16.2, hifenes en nombres de tipo. Sin breaking. [Fuente](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0) |
| Hardhat | 3.14.0 | 2026-08-20 | **Patch**: EDR platform-specific optionalDeps (reduce install size), Solidity resolver containment fix (prefix paths), fuzz test counterexample hex format. Sin breaking. [Fuente](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.14.0) |
| Hardhat | 3.13.0 | 2026-08-12 | **Feature**: `--tolerance` para snapshot-check Solidity tests, configVariable default values. Sin breaking para commit-reveal. [Fuente](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.13.0) |
| Hardhat | **3.12.0** | 2026-07-30 | --grep-exclude (negacion de filtros de tests), experimental Amsterdam SLOTNUM opcode. Sin breaking de relevancia para commit-reveal. [Fuente](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.12.0) |
| Hardhat | 3.11.x | 2026-06 | Amsterdam experimental support. [Fuente](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.11.1) |

**Regla de upgrade:**
1. `pragmatic: "=0.8.28"` → cambiar a `">=0.8.28, <0.9.0"` si se desea flexibility
2. O pin hard: mantener `0.8.28` y auditar cada upgrade de compiler en CI
3. Si se migra a 0.8.34+: verificar Yul IR de storage writes (critical fix)
4. Si se migra a 0.8.35+: evaluar si `erc7201` beneficios para namespaced storage en CommitRevealResolver

---

## 7b. OpenZeppelin v5.5+ — Migration Notes (OZ v5.7.0 estable)

> **Importante:** OZ v5.7.0 fue liberado 2026-07-29. Breaking changes CRITICOS para CryptoDuels.

### ERC1967Proxy mandate initialization (BREAKING — v5.7.0)

- `ERC1967Proxy` y `TransparentUpgradeableProxy` REQUIEREN ahora `initialize()` en el constructor. Deploy sin init reverts con `ERC1967ProxyUninitialized`.
- Se introduce `_unsafeAllowUninitialized()` como hook para opt-out (por defecto false).
- Un mock `ERC1967ProxyUnsafe` se incluye para test cases que necesitan proxy sin init.
- **IMPACTO CRITICO para CryptoDuels:** El deploy script de `CommitRevealResolver` usa `hardhat-deploy` con UUPS proxy. El deploy MUST incluir `runUpgrade: false` con `initialize()` data encoded en el proxy constructor.
- **Accion inmediata:** verificar `deployments/CommitRevealResolver.json` y el deploy script — asegurar que el proxy se inicializa correctamente con `initialize()` al deploy.
- **Fuente:** [OZ PR #5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906) (migrado de milestone 5.6 → 5.7.0), [CHANGELOG v5.7.0](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0)

### EIP712 ShortString ≤31 bytes limit (BREAKING — v5.7.0)

- `EIP712` domain `name` y `version` ahora DEBEN caber en ≤31 bytes (ShortString). Longues strings revert con `ShortStrings.StringTooLong`.
- Se usa `immutable storage` en lugar de storage fallback para domain values largos.
- **IMPACTO BAJO para CryptoDuels:** `CommitRevealResolver` NO usa EIP712 directamente. Si se usa SIWE/EIP-712 en el futuro, verificar que names ≤31 bytes.
- **Fuente:** [OZ PR #6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631)

### contracts-upgradeable alias removal (v5.5 → v6, confirmada)

- `contracts-upgradeable/Initializable.sol` → `contracts/Initializable.sol`
- `contracts-upgradeable/UUPSUpgradeable.sol` → `contracts/UUPSUpgradeable.sol`
- **IMPACTO MEDIO para CryptoDuels:** si `CommitRevealResolver` hereda de `UUPSUpgradeable`, los imports deberan migrar de `@openzeppelin/contracts-upgradeable/` a `@openzeppelin/contracts/`
- **Timeline:** Breaking en OZ v6 (sin fecha fija). Migrar en el proximo upgrade de OZ
- **Fuente:** [OZ PR #5941](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5941)

### ReentrancyGuard flagged as stateless (v5.5 → v6)

- `ReentrancyGuard` y `ReentrancyGuardTransient` marcados como stateless
- **IMPACTO BAJO para CryptoDuels:** commit-reveal NO necesita ReentrancyGuard (no hay external calls antes de checks-effects)
- En OZ v6: podrian ser eliminados o marcados como deprecated
- **Fuente:** [OZ PR #5944](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5944)

### OZ v5.7.0 stable — RateLimiter, Create3, ERC1967Clones (ahora estable)

- `RateLimiter` (refilling token bucket + sliding window counter) — ya estable, no pre-release
- `Create3` (deploy determinista via salt) — ya estable
- `ERC1967Clones` (minimal ERC-1967 proxy via CREATE/CREATE2) — ya estable
- `SimulateCall` (call simulation utilities, revert-based inspection)
- `InteroperableAddress` overflow fix (InteroperableAddress parsing de direcciones grandes)
- **Estado:** todo estable en v5.7.0. NO usar `RateLimiter` o `ERC1967Clones` en produccion hasta validar compatibilidad con Ronin L2.
- **Fuente:** [OZ v5.7.0](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0)

---

## 8. Ejemplo: RPS Commit-Reveal (gameType 4)

> La lógica de victoria `(c2 + 1) % 3 == c1` es idéntica al VRF-instant de
> `add-game/references/rps-example.md`. La diferencia es el flujo de 2 fases.

```typescript
// apps/web/src/games/rock-paper-scissors-cr/config.ts
import type { CommitRevealPlugin } from "../types";
import { RPSChoiceSelector } from "./ChoiceSelector";
import { RPSRevealAnimation } from "./RevealAnimation";
import { HandFist } from "@phosphor-icons/react";

export const rockPaperScissorsCommitReveal: CommitRevealPlugin = {
  id: 4, // gameType 4 — gameType 3 es VRF-instant RPS
  type: "commit-reveal",
  name: "Piedra/Papel/Tijera",
  description: "Elige tu arma — queda oculta hasta que ambos revelen.",
  icon: HandFist,
  rules: "Piedra gana a Tijera, Tijera gana a Papel, Papel gana a Piedra.",
  choiceLabels: ["Piedra", "Papel", "Tijera"],
  ChoiceSelector: RPSChoiceSelector,
  RevealAnimation: RPSRevealAnimation,
  determineWinner(c1, c2) {
    if (c1 === c2) return "tie";
    return (c2 + 1) % 3 === c1 ? 1 : 2;
  },
};
```

**Checklist pre-deploy:**

- [ ] Salt 32 bytes via `crypto.getRandomValues` (nunca `Math.random`). Entropia minima 256 bits
- [ ] `msg.sender` + `duelId` ambos incluidos en el commitment hash (anti-replay cross-player y cross-duelo)
- [ ] `MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL` >= 5 bloques (anti same-tx commit+reveal)
- [ ] `REVEAL_DEADLINE_BLOCKS` calculado para block time REAL del entorno (NO copiar 100 de la doc legacy)
- [ ] `choice > MAX_CHOICE` revierte con `InvalidChoice`
- [ ] `claimTimeout` (reveal phase) y `claimCommitTimeout` (commit phase) ambos implementados con _phases pattern
- [ ] `COMMIT_DEADLINE_BLOCKS` = 2000 (~5 min a 0.15s/bloque post-L2 Ronin), NO 100 legacy
- [ ] Deadline en bloques, no timestamp (timestamps son manipulables ±15s por proposer)
- [ ] Tie-break usa `block.prevrandao`, NO `blockhash` (post-L2 blockhash expira en ~38s)
- [ ] Todos los eventos emitidos (CommitmentSubmitted, ChoiceRevealed, DuelResolved, TimeoutClaimed)
- [ ] `determineWinner` produce resultados idénticos al contrato (test los 9 pares RPS)
- [ ] Salt limpiado de localStorage tras resolución (`clearSalt(duelId)`)
- [ ] Frontend lee `BLOCK_TIME_MS` desde env, NO hardcodea 3000ms

---

### Salt Recovery

If the player clears localStorage or switches device between commit and reveal, they CANNOT reveal their choice. The opponent wins by timeout claim. This is an inherent risk of commit-reveal.

**Mitigation UX:**
1. **Pre-commit warning**: "Your secret choice will be stored locally. Do not clear browser data until the game resolves (~5 minutes)."
2. **Salt backup**: Offer "Copy recovery key" button after commit. The recovery key = `base64(JSON.stringify({ salt, choice, duelId }))`. Player can paste it on another device.
3. **Import flow**: On the reveal page, if salt is missing from localStorage, show "Import recovery key" input before showing the timeout countdown.
4. **sessionStorage backup**: Also persist to sessionStorage as secondary store (survives page reload but not tab close — an extra safety net).

**Anti-pattern:** Silently losing the salt and showing "You lost by timeout" with no explanation of what happened or why.

**On-chain reality:** There is NO contract-level salt recovery mechanism. If the salt is lost, the timeout claim is the correct outcome. The mitigations above are UX-only.

---

### Single-Commit Timeout

If Player A commits but Player B never does, Player A is stuck in `waiting-opponent` state indefinitely. The current contract only handles the reveal-phase timeout (both committed, one doesn't reveal).

**Required: Commit-phase timeout**

Add to `CommitRevealResolver.sol` (integrating con la estructura `_phases` de la seccion 2):

```solidity
// Ronin post-L2 block time ~0.15s → 5min ≈ 2000 bloques.
// Identico a REVEAL_DEADLINE_BLOCKS para consistencia temporal.
uint256 public constant COMMIT_DEADLINE_BLOCKS = 2000;

function claimCommitTimeout(uint256 duelId) external {
    DuelPhase storage phase = _phases[duelId];

    // Fase reveal nunca se activo (ninguno revelo) → solo posible si alguien
    // committeo y el otro nunca lo hizo, o ambos committearon y el reveal deadline paso.
    // Si revealDeadlineBlock == 0, nadie revelo en la ventana → verificar si uno
    // committeo y el otro no.
    address p1 = _player1(duelId); address p2 = _player2(duelId);
    bool r1 = _commitments[duelId][p1].revealed;
    bool r2 = _commitments[duelId][p2].revealed;

    // Bloquear si ambos ya revelaron (ya se resolvio)
    if (r1 && r2) revert NothingToTimeout();

    // Si revealDeadlineBlock > 0 pero nadie revelo → timeout revela
    // Si revealDeadlineBlock == 0 pero uno committeo → el otro nunca entro,
    //   o bien ambos committearon y el timeout claim es post-deadline.

    if (phase.revealDeadlineBlock > 0 && block.number > phase.revealDeadlineBlock
        && (!r1 || !r2)) {
        // Un jugador no revelo → el otro gana
        address winner = r1 ? p1 : p2;
        _awardTimeoutWin(duelId, winner);
        emit TimeoutClaimed(duelId, winner);
        return;
    }

    // Si revealDeadlineBlock == 0: verificar si un jugador committeo y el otro no.
    // Esto cubre el caso donde el otro jugador nunca unió el duelo.
    bool committed1 = _commitments[duelId][p1].hash != bytes32(0);
    bool committed2 = _commitments[duelId][p2].hash != bytes32(0);

    // Solo un jugador committeo y el deadline de commit paso
    if (committed1 != committed2
        && block.number > (_commitments[duelId][committed1 ? p1 : p2].commitBlock
                           + COMMIT_DEADLINE_BLOCKS)) {
        // Ninguno jugo → refund a ambos
        _cancelDuel(duelId);
        emit CommitTimeoutRefunded(duelId, committed1 ? p1 : p2);
        return;
    }

    revert NothingToTimeout();
}
```

- `COMMIT_DEADLINE_BLOCKS = 2000` → ~5 min a 0.15 s/bloque post-L2 Ronin
- Verifica ambos casos: reveal-phase timeout (uno no revela) y commit-phase timeout (uno nunca committea)
- `commitBlock` es la clave: se calcula al committear y sirve de referencia para el timeout
- Si solo uno committeo → refund (nadie jugo). Si ambos committearon pero uno no revelo → el otro gana

**Frontend:** Mostrar countdown "Esperando al oponente... (4:32 restantes)" con boton "Anular y reembolsar" activo tras COMMIT_DEADLINE_BLOCKS.

**Anti-pattern:** Depender del backend para detectar commits abandonados — el timeout DEBE ser ejecutable on-chain por el jugador.

---

### `_awardTimeoutWin` y `_cancelDuel` helpers

```solidity
// Timeout revela: el revealer anterior gana. Usa el Vault para distribuir fondos.
function _awardTimeoutWin(uint256 duelId, address winner) internal {
    IVault(vault).resolveDuel(duelId, winner);
}

// Ambos sin jugar → refund completo. El Vault revierte el entry fee a cada jugador.
function _cancelDuel(uint256 duelId) internal {
    IVault(vault).refundDuel(duelId);
}
```

> **Nota:** Si el Vault no expone `refundDuel()`, implementar refund on-chain:
> ```solidity
> function _refundBoth(uint256 duelId) internal {
>     address p1 = _player1(duelId); address p2 = _player2(duelId);
>     uint256 fee = IVault(vault).entryFee();
>     if (IVault(vault).balance(duelId) >= fee * 2) {
>         IVault(vault).withdraw(p1, fee);
>         IVault(vault).withdraw(p2, fee);
>     }
> }
> ```
> **CEI obligatorio:** consultar balance del Vault ANTES de cada external call.

---

## 9. Alternativas Modernas (2026) — cuándo NO usar commit-reveal classic

Commit-reveal vainilla sigue siendo el estandar para juegos P2P low-stake. Pero el ecosistema 2026
ofrece variantes y alternativas relevantes:

| Patron | Cuando aplica a CryptoDuels | Tradeoff vs commit-reveal |
|--------|------------------------------|----------------------------|
| **Commit-Reveal² (arxiv 2504.03936)** | NO para CryptoDuels: pensado para randomness beacons distribuidos con N validators, no para 2 jugadores | Mitiga last-revealer attack via reveal-order randomization — overkill para P2P 1v1 |
| **Encrypted mempools (Shutter Network)** | NO disponible en Ronin todavia. Uso futuro si Ronin integra threshold encryption | Elimina front-running sin gas duplicado. Requiere infra de keypers |
| **MEV mitigations off-chain (Flashbots/CoW)** | NO aplicables a Ronin 2026: sin block builder market maduro ni batch auction infra | Útiles en Ethereum mainnet, irrelevantes para Ronin L2 |
| **VRF directo (skip player choice)** | SI, para juegos donde la eleccion no aporta gameplay (CoinFlip, Dice) | Es el patron del MVP — usar `add-game` skill, NO esta |
| **ZK proofs de la eleccion** | NO para CryptoDuels: complejidad y gas no justifican | Privacidad cripto-grade pero verificacion ~300k gas + circuit work |

**Regla**: para CryptoDuels (USDC entry fee bajo-medio, juegos 1v1 instantaneos), commit-reveal classic
con las mitigaciones de este doc es la opcion correcta. Considerar alternativas SOLO si:
- Stakes superan $10k por duel → considerar VRF tie-break + auditoria adicional
- Ronin integra encrypted mempools nativos → reevaluar
- Aparecen juegos N>2 jugadores → re-disenar con commit-reveal² o threshold
- Tooling de terceros requiere interop → evaluar ERC-5732 (`commit(bytes32)` estándar; hoy incompatible con nuestra firma `commitChoice(duelId, hash)`)

> **Nota EIP-7702**: Ronin sigue en hardfork **Cancun** a fecha de mayo 2026 — Prague (que incluye 7702)
> aun no esta deployado. Esto significa que NO podemos asumir delegated transactions para que el
> backend pague el gas del reveal en nombre del jugador. Cuando Ronin migre a Prague, el segundo
> revealer podria no necesitar tener RON.

---

## 10. Referencia Cruzada

| Skill / Doc | Cuándo leer |
|-------------|-------------|
| `add-game` | Deploy/swap de resolver, game type registry, Zod schema del backend |
| `solidity-ronin` | UUPS, custom errors, EIP-1559 en Ronin |
| `ws-protocol` | Zod schema WS, parsing, autenticación SIWE |
| `frontend-web3` | Wagmi v2, escritura on-chain, wallet connection |
| `on-chain-event-listener` | Subscripción a eventos del resolver en el worker |
| `docs/product/GAMES.md` | Game type registry, plugin interface base, future games |
