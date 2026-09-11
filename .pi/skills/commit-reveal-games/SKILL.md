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

## Material de referencia

El contenido de profundidad de este documento vive en [`references/5-frontend-maquina-de-estado-ux.md`](references/5-frontend-maquina-de-estado-ux.md): 5. Frontend — Máquina de Estado UX, 6. Extensión GamePlugin, 7a. Solidity 0.8.x — Version Compatibility Chain, 7b. OpenZeppelin v5.5+ — Migration Notes (OZ v5.7.0 estable), 8. Ejemplo: RPS Commit-Reveal (gameType 4), 9. Alternativas Modernas (2026) — cuándo NO usar commit-reveal classic, 10. Referencia Cruzada.
