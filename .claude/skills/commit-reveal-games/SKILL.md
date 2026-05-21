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

> Verificado: 2026-05-15. Patron commit-reveal evergreen (Solidity 0.8.31, OZ v5). Post-MVP feature.
> **Delta 2026-05 (Q2 refresh)**: incluir `msg.sender` en commitment hash (anti-replay), recalibrar
> windows a block time post-L2 Ronin desplegado (2s, NO 3s; el 100-200ms es target marketing), `block.prevrandao` > `blockhash` para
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
pragma solidity 0.8.28;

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

    // Ronin post-L2 (DESPLEGADO, OP Stack): block time 2s — medido en mainnet y
    // Saigon, coincide con el l2BlockTime default de Optimism/Base. OJO: Ronin
    // anuncio un target de 100-200ms, pero la cadencia DESPLEGADA es 2s. Recalibrar
    // SIEMPRE desde la cadena viva al deploy, nunca confiar en el numero del anuncio.
    // Para ~5min de reveal window: 5min * 60s / 2s = 150 bloques.
    // PRE-L2 (~3s/bloque) usaba 100 bloques. NO copiar ese valor sin recalcular.
    uint256 public constant REVEAL_DEADLINE_BLOCKS = 150;
    // Minimo de bloques entre commit y reveal — bloquea ataque "same-tx" (un contrato
    // que llame commitChoice y revealChoice en la misma tx). Con block time 2s,
    // 2 bloques ≈ 4s — suficiente delay sin penalizar UX humana.
    uint256 public constant MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL = 2;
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
        //   con bloques de 2s = ~8.5min de ventana; mas holgada que los ~38s que daria
        //   el target marketing 100-200ms, pero prevrandao sigue siendo preferible).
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

> Cross-ref: `ws-protocol` para Zod schema. `evm-event-listener` para subscripción a eventos.

---

## 5. Frontend — Máquina de Estado UX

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
// Ronin pre-L2: 3s. Ronin post-L2 desplegado (OP Stack): 2s (medido mainnet+Saigon;
// el target marketing 100-200ms NO es la cadencia desplegada). Default 2000ms.
const BLOCK_TIME_MS = Number(process.env.NEXT_PUBLIC_RONIN_BLOCK_TIME_MS ?? 2000);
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

## 7. Ejemplo: RPS Commit-Reveal (gameType 4)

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
- [ ] `claimTimeout` (reveal phase) y `claimCommitTimeout` (commit phase) ambos implementados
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

Add to `CommitRevealResolver.sol`:
```solidity
uint256 public constant COMMIT_DEADLINE_BLOCKS = 100; // ~5 minutes on Ronin (3s blocks)

function claimCommitTimeout(uint256 duelId) external {
    Duel storage duel = duels[duelId];
    require(duel.status == DuelStatus.COMMIT_PHASE, "Not in commit phase");
    require(block.number > duel.createdAtBlock + COMMIT_DEADLINE_BLOCKS, "Deadline not reached");
    require(duel.commitHash[msg.sender] != bytes32(0), "Caller has not committed");
    require(duel.commitHash[_opponent(duelId, msg.sender)] == bytes32(0), "Opponent already committed");

    // Refund both players (neither played)
    _cancelDuel(duelId);
}
```

**Frontend:** Show countdown "Waiting for opponent to choose... (4:32 remaining)" with a "Cancel and refund" button that becomes active after COMMIT_DEADLINE_BLOCKS.

**Anti-pattern:** Relying on the backend to detect abandoned commits — the timeout MUST be enforceable on-chain by the player themselves.

---

## 8. Alternativas Modernas (2026) — cuándo NO usar commit-reveal classic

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

## Referencia Cruzada

| Skill / Doc | Cuándo leer |
|-------------|-------------|
| `add-game` | Deploy/swap de resolver, game type registry, Zod schema del backend |
| `solidity-ronin` | UUPS, custom errors, EIP-1559 en Ronin |
| `ws-protocol` | Zod schema WS, parsing, autenticación SIWE |
| `frontend-web3` | Wagmi v2, escritura on-chain, wallet connection |
| `evm-event-listener` | Subscripción a eventos del resolver en el worker |
| `docs/GAMES.md` | Game type registry, plugin interface base, future games |
