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

> Verificado: 2026-04-02. Patron commit-reveal evergreen (Solidity 0.8.28, OZ v5). Post-MVP feature.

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
    error NothingToTimeout();

    // Ronin ~3s/bloque. 100 bloques ≈ 5 minutos.
    uint256 public constant REVEAL_DEADLINE_BLOCKS = 100;
    uint8   public constant MAX_CHOICE = 2; // 0=Rock 1=Paper 2=Scissors

    struct Commitment { bytes32 hash; uint8 choice; bool revealed; }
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

    // duelId en el hash previene replay cross-duelo
    if (keccak256(abi.encodePacked(duelId, choice, salt)) != c.hash)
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
        // blockhash acceptable para P2P bajo riesgo; para stakes altos: integrar VRF
        winner = uint256(blockhash(phase.revealDeadlineBlock)) % 2 == 0 ? p1 : p2;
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
| Salt débil — 3 opciones trivialmente brute-forceables | Salt 32 bytes de `crypto.getRandomValues`. Sin salt: 3 hashes posibles |
| Replay cross-duelo | `duelId` incluido en el hash. NUNCA omitirlo |
| Front-running del reveal | Fase reveal abre solo cuando AMBOS han committeado |
| Griefing — perdedor no revela | `claimTimeout` tras `REVEAL_DEADLINE_BLOCKS` |
| Double-commit | `if (c.hash != 0) revert AlreadyCommitted()` |
| Choice fuera de rango | `if (choice > MAX_CHOICE) revert InvalidChoice()` |
| Gas segundo revealer | Documentar en UX; considerar Ronin Gas Sponsoring |

**Fórmula canónica:**
```solidity
bytes32 commitment = keccak256(abi.encodePacked(duelId, choice, salt));
// NO incluir msg.sender — el contrato ya verifica quién llama
```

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

// Countdown: blocksRemaining proviene del evento BothCommitted
const secondsRemaining = blocksRemaining * 3; // Ronin ~3s/bloque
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

export function buildCommitment(duelId: bigint, choice: number, salt: `0x${string}`): `0x${string}` {
  return keccak256(encodePacked(["uint256", "uint8", "bytes32"], [duelId, choice, salt]));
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

- [ ] Salt 32 bytes via `crypto.getRandomValues` (nunca `Math.random`)
- [ ] `duelId` incluido en el commitment hash
- [ ] `choice > MAX_CHOICE` revierte con `InvalidChoice`
- [ ] `claimTimeout` funciona cuando solo un jugador reveló
- [ ] Deadline en bloques, no timestamp
- [ ] Todos los eventos emitidos (CommitmentSubmitted, ChoiceRevealed, DuelResolved, TimeoutClaimed)
- [ ] `determineWinner` produce resultados idénticos al contrato (test los 9 pares RPS)
- [ ] Salt limpiado de localStorage tras resolución (`clearSalt(duelId)`)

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

## Referencia Cruzada

| Skill / Doc | Cuándo leer |
|-------------|-------------|
| `add-game` | Deploy/swap de resolver, game type registry, Zod schema del backend |
| `solidity-ronin` | UUPS, custom errors, EIP-1559 en Ronin |
| `ws-protocol` | Zod schema WS, parsing, autenticación SIWE |
| `frontend-web3` | Wagmi v2, escritura on-chain, wallet connection |
| `evm-event-listener` | Subscripción a eventos del resolver en el worker |
| `docs/GAMES.md` | Game type registry, plugin interface base, future games |
