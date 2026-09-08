---
name: commit-reveal-games
description: >-
  Commit-reveal pattern for CryptoDuels P2P games where players choose (post-MVP).
  2-phase on-chain flow: commit hash(choice+salt) → reveal choice+salt → resolve.
  Covers CommitRevealResolver contract, anti-griefing timeouts, salt security,
  frontend 2-phase UX, backend WS coordination, and GamePlugin extension.
  Triggers: commit-reveal, commit reveal, RPS choice, player choice, hidden choice,
  hash commitment, reveal phase, timeout claim, CommitRevealResolver, multi-phase game.
trigger: "cuando implementes juegos con elección del jugador (commit-reveal), NO para VRF-instant"
scope: root
auto_invoke:
  - "implementar juego con elección del jugador"
  - "patrón commit-reveal"
  - "Rock Paper Scissors con elección real"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, WebSearch
metadata:
  filePattern:
    - "**/CommitRevealResolver*"
    - "**/commit-reveal*"
  bashPattern:
    - "commitChoice"
    - "revealChoice"
    - "CommitReveal"
  priority: 70
---

## Context Economy

> **Lazy-load rule**: Self-contained. Cross-reference `add-game` only for the game type registry
> and deploy/swap procedure. Read `add-game/references/rps-example.md` only to contrast the
> VRF-instant RPS implementation against this commit-reveal version.

> Verificado: 2026-08-26. Patron commit-reveal evergreen (Solidity 0.8.28 pin, OZ v5.7.0 estable). Post-MVP feature.
> **Delta 2026-09-08 (Hardhat 3.15/3.16)**: Hardhat 3.15.0 — compilacion de Solidity tests mas rapida (parsing
> inline portado a Rust), templates suben a Solidity 0.8.34 + forge-std 1.16.2, soporte de hifenes en nombres
> de tipo del compilador. 3.16.0 — plugin `hardhat-slang-solx` (backend alternativo Solidity, experimental opt-in).
> Sin breaking changes. No afecta commit-reveal. [Fuente 3.15.0](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0)
> [Fuente 3.16.0](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0)
> **Delta 2026-08-26 (Hardhat 3.13/3.14)**: Hardhat 3.13.0 — `--tolerance` para snapshot-check (±% drift),
> configVariable default values en hardhat.config.ts. 3.14.0 — EDR platform-specific deps (reduce install size),
> Solidity resolver containment fix (prefix paths), fuzz test counterexample hex format. Sin breaking changes
> relevantes para commit-reveal. Proyecto package.json tiene `^3.13.0`.
> **Delta 2026-08-18 (Motion 13.x refresh)**: Framer Motion 13.0.x/13.1.0 — hardware SVG acceleration,
> AnimatePresence safe-reduce, skipAnimations WCAG 2.2, motion/react entrypoint, AnimatePresence de-interleave.
> **Delta 2026-08-04 (Q3 refresh)**: OZ v5.7.0 stable — ERC1967Proxy mandate initialization (BREAKING),
> Create3/ERC1967Clones/RateLimiter ahora stable, EIP712 ShortString ≤31 bytes limit. Hardhat 3.12.0
> --grep-exclude + experimental Amsterdam SLOTNUM (0x4b).
> **Delta 2026-07-28 (Q3 refresh)**: Solidity 0.8.34/0.8.35/0.8.36 release notes, EVM version pinning
> requirement (0.8.31+ default `osaka`, 0.8.36 adds `amsterdam` experimental), OZ v5.7 Create3 y
> ERC1967Clones libs, erc7201 builtin (0.8.35), hardhat 3.11.x Amsterdam support.
> **Delta 2026-07 (Q3 refresh)**: corregir claimCommitTimeout (codigo legacy → _phases pattern),
> COMMIT_DEADLINE_BLOCKS post-L2 recalc, evm-event-listener → on-chain-event-listener,
> _awardTimeoutWin implementacion, OZ v5.5+ migration note, OZ v5.7 RateLimiter lib ref.
> **Delta 2026-05 (Q2 refresh)**: incluir `msg.sender` en commitment hash (anti-replay), recalibrar
> windows a block time post-L2 Ronin (100-200ms, NO 3s), `block.prevrandao` > `blockhash` para
> tie-break, aviso time separation commit↔reveal, nota ERC-5732 compat futura, ref OWASP SC Top 10.

# Commit-Reveal Games — End-to-End Guide

> Pattern for P2P games where players make a real choice (post-MVP).
> Complements `add-game` (VRF-instant only). NEVER duplicate content from it.

---

## 1. Panorama del Patrón

**Problema:** En RPS, ambos jugadores deben elegir sin ver la elección del oponente. En blockchain,
las transacciones son públicas — el jugador 2 podría ver la tx del jugador 1 en el mempool y elegir
la opción ganadora. La solución es comprometerse con un hash antes de revelar.

**Flujo de 2 fases:**

```
Fase 1 — Commit (ambos independientemente):
  salt     = crypto.getRandomValues(32 bytes)           // off-chain
  hash     = keccak256(duelId, choice, salt)            // off-chain
  tx       = commitChoice(duelId, hash)                 // on-chain
  Contrato almacena hash; cuando AMBOS committearon → activa deadline de reveal

Fase 2 — Reveal (solo cuando ambos han committeado):
  tx       = revealChoice(duelId, choice, salt)         // on-chain
  Contrato verifica keccak256(duelId, choice, salt) == storedHash
  Segundo reveal → resolución automática
```

**Cuándo usar commit-reveal vs VRF-instant:**

| Criterio | VRF-instant | Commit-reveal |
|----------|-------------|---------------|
| Jugador NO elige | Si (CoinFlip, Dice) | No |
| Jugador SÍ elige | No | Si (RPS, futuro) |
| Gas por duelo | 1 tx VRF | 4 tx (2 commit + 2 reveal) |
| Griefing risk | Ninguno | Alto — requiere timeout |
| Timing | ~6s | Minutos (espera oponente) |

---

## 2. Contrato: `CommitRevealResolver.sol`

### Storage y errores

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28; // PIN: 0.8.28 (proyecto). 0.8.35+ introduces erc7201, 0.8.36 default EVM changed.

// Hardhat config (hardhat.config.ts):
//   solidity: {
//     version: "0.8.28",
//     settings: {
//       evmVersion: "osaka", // 0.8.31+ default. Ronin L2 (OP Stack) — pin explicito.
//       // 0.8.36 adds experimental "amsterdam" — NO usar en produccion.
//     }
//   }
//
// Por que pin EVM version:
// - Solidity 0.8.31+ cambio default de EVM a "osaka" (post-Cancun features).
// - Solidity 0.8.36 agrega "amsterdam" experimental (post-Bonded).
// - Ronin L2 hardfork status puede no coincidir con Solidity defaults.
// - Hardhat 3.12.0+ agrega soporte experimental para hardfork Amsterdam con
//   EIP-7843 SLOTNUM opcode (0x4b) — simula slotNumber incrementando por bloque.
// - Pin explicito evita cambios no anticipados en codegen/opcode generation.
// - Fuentes:
//   - Solidity 0.8.36: https://github.com/argotorg/solidity/releases/tag/v0.8.36
//   - Solidity 0.8.35: https://github.com/argotorg/solidity/releases/tag/v0.8.35
//   - Solidity 0.8.34: https://github.com/argotorg/solidity/releases/tag/v0.8.34
//   - Hardhat 3.12.0: https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.12.0
//
// Hardhat 3.12.0 features para tests (baja relevancia para commit-reveal):
// - --grep-exclude flag en tests Solidity y Mocha (negacion de --grep)
// - SlotNum opcode experimental (EIP-7843) — no aplica a Ronin post-L2
// - Fixed stack traces en Solidity test failures (-vvv)
// - Fuentes:
//   - Hardhat 3.12.0 release: https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.12.0
//   - #8442 grep-exclude: https://github.com/NomicFoundation/hardhat/pull/8442
//   - #8472 Amsterdam SLOTNUM: https://github.com/NomicFoundation/hardhat/pull/8472
//
// Hardhat 3.15.0 (2026-08-27) — compilacion Solidity tests mas rapida (parsing Rust),
//   templates suben a Solidity 0.8.34 + forge-std 1.16.2. Sin breaking.
//   https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0
// Hardhat 3.16.0 (2026-09-07) — plugin hardhat-slang-solx (backend alternativo, opt-in).
//   Sin breaking. https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0

contract CommitRevealResolver {
    // Custom errors — no require strings
    error AlreadyCommitted();
    error NotBothCommitted();
    error AlreadyRevealed();
    error InvalidCommitment();
    error InvalidChoice();
    error RevealDeadlineNotPassed();
    error RevealDeadlinePassed();
    error RevealTooEarly();      // commit y reveal en mismo bloque/ventana minima
    error NothingToTimeout();

    // Ronin post-L2 (Q2 2026): block time 100-200ms. Para ~5min de reveal window:
    // 5min * 60s / 0.15s ≈ 2000 bloques. Recalibrar segun bloque time real al deploy.
    // PRE-L2 (~3s/bloque) usaba 100 bloques. NO copiar ese valor sin recalcular.
    uint256 public constant REVEAL_DEADLINE_BLOCKS = 2000;
    // Minimo de bloques entre commit y reveal — bloquea ataque "same-tx" (un contrato
    // que llame commitChoice y revealChoice en la misma tx). Con block time 150ms,
    // 5 bloques ≈ 750ms — suficiente delay sin penalizar UX humana.
    uint256 public constant MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL = 5;
    uint8   public constant MAX_CHOICE = 2; // 0=Rock 1=Paper 2=Scissors

    struct Commitment { bytes32 hash; uint8 choice; bool revealed; uint256 commitBlock; }
    struct DuelPhase  { bool p1Committed; bool p2Committed; uint256 revealDeadlineBlock; }

    mapping(uint256 => mapping(address => Commitment)) private _commitments;
    mapping(uint256 => DuelPhase)                      private _phases;

    address public immutable vault;
    constructor(address _vault) { vault = _vault; }
}
```

### `commitChoice`

```solidity
function commitChoice(uint256 duelId, bytes32 commitment) external {
    DuelPhase  storage phase = _phases[duelId];
    Commitment storage c     = _commitments[duelId][msg.sender];

    if (phase.revealDeadlineBlock != 0) revert RevealDeadlinePassed();
    if (c.hash != bytes32(0))           revert AlreadyCommitted();
    _requireActivePlayer(duelId, msg.sender); // verifica contra el Vault

    c.hash = commitment;
    c.commitBlock = block.number; // anchor para MIN_BLOCKS_BETWEEN

    bool isP1 = _isPlayer1(duelId, msg.sender);
    if (isP1) phase.p1Committed = true; else phase.p2Committed = true;

    if (phase.p1Committed && phase.p2Committed) {
        phase.revealDeadlineBlock = block.number + REVEAL_DEADLINE_BLOCKS;
        emit BothCommitted(duelId, phase.revealDeadlineBlock);
    }
    emit CommitmentSubmitted(duelId, msg.sender);
}
```

### `revealChoice`

```solidity
function revealChoice(uint256 duelId, uint8 choice, bytes32 salt) external {
    DuelPhase  storage phase = _phases[duelId];
    Commitment storage c     = _commitments[duelId][msg.sender];

    if (phase.revealDeadlineBlock == 0)             revert NotBothCommitted();
    if (block.number > phase.revealDeadlineBlock)   revert RevealDeadlinePassed();
    if (c.revealed)                                 revert AlreadyRevealed();
    if (choice > MAX_CHOICE)                        revert InvalidChoice();
    // Time separation commit↔reveal — bloquea ataque "reveal en la misma tx que commit"
    if (block.number < c.commitBlock + MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL)
        revert RevealTooEarly();

    // CRITICO: msg.sender + duelId previenen replay cross-player y cross-duelo.
    // Sin msg.sender, otro jugador podria copiar tu commitment hash desde el evento
    // CommitmentSubmitted y reusarlo (el contrato no podria distinguir quien es el dueno).
    if (keccak256(abi.encodePacked(msg.sender, duelId, choice, salt)) != c.hash)
        revert InvalidCommitment();

    // Checks-effects-interactions
    c.choice = choice; c.revealed = true;
    emit ChoiceRevealed(duelId, msg.sender);

    address p1 = _player1(duelId); address p2 = _player2(duelId);
    if (_commitments[duelId][p1].revealed && _commitments[duelId][p2].revealed)
        _resolve(duelId);
}
```

### `claimTimeout` (anti-griefing)

```solidity
function claimTimeout(uint256 duelId) external {
    DuelPhase storage phase = _phases[duelId];
    if (phase.revealDeadlineBlock == 0)               revert NothingToTimeout();
    if (block.number <= phase.revealDeadlineBlock)    revert RevealDeadlineNotPassed();

    address p1 = _player1(duelId); address p2 = _player2(duelId);
    bool r1 = _commitments[duelId][p1].revealed;
    bool r2 = _commitments[duelId][p2].revealed;

    if (!r1 && !r2) revert NothingToTimeout();
    if (r1 && r2)   revert NothingToTimeout(); // ya resuelto en revealChoice

    address winner = r1 ? p1 : p2;
    _awardTimeoutWin(duelId, winner);
    emit TimeoutClaimed(duelId, winner);
}
```

### `_resolve` (RPS) y eventos

```solidity
function _resolve(uint256 duelId) internal {
    address p1 = _player1(duelId); address p2 = _player2(duelId);
    uint8 c1 = _commitments[duelId][p1].choice;
    uint8 c2 = _commitments[duelId][p2].choice;
    DuelPhase storage phase = _phases[duelId];

    address winner;
    if (c1 == c2) {
        // Tie-break: prevrandao > blockhash en 2026.
        // - blockhash(N) devuelve 0 si N esta fuera de los ultimos 256 bloques (post-L2
        //   con bloques de 150ms = solo ~38s de ventana — muy fragil).
        // - block.prevrandao (EIP-4399) viene del RANDAO del beacon. En L2/Ronin que
        //   herede de L1 es la opcion preferida. Conserva sesgo low-stake (proposer
        //   puede withhold), pero suficiente para tie-break en P2P duels.
        // Para stakes altos: usar Ronin VRF en lugar de prevrandao.
        winner = uint256(keccak256(abi.encodePacked(block.prevrandao, duelId))) % 2 == 0 ? p1 : p2;
    } else {
        winner = (c2 + 1) % 3 == c1 ? p1 : p2; // (p2+1)%3==p1 → p1 gana
    }
    IVault(vault).resolveDuel(duelId, winner); // Vault hace CEI internamente
    emit DuelResolved(duelId, winner, c1, c2);
}

event CommitmentSubmitted(uint256 indexed duelId, address indexed player);
event BothCommitted(uint256 indexed duelId, uint256 revealDeadlineBlock);
event ChoiceRevealed(uint256 indexed duelId, address indexed player);
event DuelResolved(uint256 indexed duelId, address indexed winner, uint8 c1, uint8 c2);
event TimeoutClaimed(uint256 indexed duelId, address indexed winner);
event CommitTimeoutRefunded(uint256 indexed duelId, address indexed player);
```

**Integración Vault:** mismo `setGameResolver(address)` que VRF-instant. La diferencia es que el
Vault NO llama VRF — el resolver llama `vault.resolveDuel(duelId, winner)` directamente.

---

## 3. Seguridad

| Vector | Mitigación |
|--------|------------|
| Salt débil — 3 opciones trivialmente brute-forceables | Salt 32 bytes de `crypto.getRandomValues`. Sin salt: 3 hashes posibles. Entropia minima 256 bits |
| Replay cross-duelo | `duelId` incluido en el hash. NUNCA omitirlo |
| Replay cross-player (commitment copy) | `msg.sender` incluido en el hash. Sin esto, otro jugador podria copiar tu hash desde el evento `CommitmentSubmitted` y reusarlo |
| Front-running del reveal | Fase reveal abre solo cuando AMBOS han committeado |
| Griefing — perdedor no revela | `claimTimeout` tras `REVEAL_DEADLINE_BLOCKS` |
| Same-tx commit+reveal (smart contract abuse) | `MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL` — minimo 5 bloques (~750ms post-L2) |
| Double-commit | `if (c.hash != 0) revert AlreadyCommitted()` |
| Choice fuera de rango | `if (choice > MAX_CHOICE) revert InvalidChoice()` |
| Gas segundo revealer | Documentar en UX; considerar Ronin Gas Sponsoring |
| Tie-break manipulable (blockhash expira) | `block.prevrandao` (EIP-4399) en lugar de `blockhash` para post-L2 con bloques cortos |
| Metadata leakage (byte-size analysis) | Padding de transacciones cuando privacidad importa. P2P duels low-stake: aceptable |
| DoS/Griefing (OWASP SC Top 10 2026, #4) | Timeouts en AMBAS fases (commit y reveal) evitan lock de fondos. Sin timeout = griefing trivial |

**Fórmula canónica (2026 — incluye `msg.sender`):**
```solidity
// Backend / Frontend genera:
bytes32 commitment = keccak256(abi.encodePacked(msg.sender, duelId, choice, salt));
// El contrato verifica con msg.sender en revealChoice — previene replay cross-player.
// NO usar abi.encode (sin Packed) — bytes32 sufren padding y producen hashes distintos
// para los mismos datos. SIEMPRE encodePacked con tipos fijos (no arrays/strings dinamicos).
```

> **Heuristica entropy**: si la entropia del input es menor que la del salt (3 opciones RPS = ~1.6 bits),
> el atacante NO puede brute-forcear el hash directamente, pero tampoco lo necesita: solo necesita probar
> los `2^(salt_bits)` hashes posibles. Con salt de 256 bits eso es computacionalmente imposible.
> Salt < 128 bits = INSEGURO. NUNCA usar `Math.random()` (32 bits efectivos en V8).

---

## 4. Protocolo WS Backend

El backend NO conoce las elecciones. Solo retransmite confirmaciones de eventos on-chain.

```typescript
// Cliente → Servidor
type CommitRevealClientMsg =
  | { type: "commit:submit"; duelId: string; txHash: string }
  | { type: "reveal:submit"; duelId: string; txHash: string }

// Servidor → Cliente
type CommitRevealServerMsg =
  | { type: "commit:confirmed";       duelId: string; player: string }
  | { type: "opponent:committed";     duelId: string; revealDeadlineBlock: number }
  | { type: "reveal:confirmed";       duelId: string; player: string }
  | { type: "reveal:timeout-warning"; duelId: string; blocksRemaining: number }
  | { type: "duel:resolved";          duelId: string; winner: string }
```

El worker escucha `CommitmentSubmitted`, `BothCommitted`, `ChoiceRevealed`, `DuelResolved`.
Emite `reveal:timeout-warning` cuando `blocksRemaining <= 20` (~60s en Ronin).

> Cross-ref: `ws-protocol` para Zod schema. `on-chain-event-listener` para subscripción a eventos.

---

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
| `docs/GAMES.md` | Game type registry, plugin interface base, future games |
