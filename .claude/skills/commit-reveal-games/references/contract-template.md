# CommitRevealResolver — Contract Template

> Reference completa del contrato. El SKILL.md principal incluye solo las firmas + fórmula canónica.

## Storage y errores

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

    // Ronin post-OP Stack (desplegado mayo 2026): block time 2s medido en mainnet y Saigon.
    // OJO: el target de marketing era 100-200ms (15x speedup vs L1). La cadencia DESPLEGADA
    // es 2s. Recalibrar SIEMPRE desde la cadena viva al deploy, nunca confiar en el numero
    // del anuncio. ~5min reveal window: 5min * 60s / 2s = 150 bloques.
    uint256 public constant REVEAL_DEADLINE_BLOCKS = 150;
    // Minimo de bloques entre commit y reveal — bloquea ataque "same-tx".
    // Con block time 2s, 2 bloques ≈ 4s — suficiente delay sin penalizar UX humana.
    uint256 public constant MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL = 2;
    // Commit-phase timeout: si el oponente no commitea. ~5min = 150 bloques.
    uint256 public constant COMMIT_DEADLINE_BLOCKS = 150;
    uint8   public constant MAX_CHOICE = 2; // 0=Rock 1=Paper 2=Scissors

    struct Commitment { bytes32 hash; uint8 choice; bool revealed; uint256 commitBlock; }
    struct DuelPhase  { bool p1Committed; bool p2Committed; uint256 revealDeadlineBlock; }

    mapping(uint256 => mapping(address => Commitment)) private _commitments;
    mapping(uint256 => DuelPhase)                      private _phases;

    address public immutable vault;
    constructor(address _vault) { vault = _vault; }
}
```

## `commitChoice`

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

## `revealChoice`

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

## `claimTimeout` (anti-griefing, fase reveal)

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

## `claimCommitTimeout` (anti-griefing, fase commit)

Si el oponente no commitea, el jugador que sí lo hizo puede cancelar y recuperar el entry fee.

```solidity
function claimCommitTimeout(uint256 duelId) external {
    DuelPhase storage phase = _phases[duelId];
    Commitment storage myC  = _commitments[duelId][msg.sender];

    // Solo quien ya committeó puede reclamar el timeout de commit
    if (myC.hash == bytes32(0))              revert NothingToTimeout();
    if (phase.p1Committed && phase.p2Committed) revert NothingToTimeout(); // ambos ok
    if (block.number <= _commitStartBlock[duelId] + COMMIT_DEADLINE_BLOCKS)
        revert RevealDeadlineNotPassed();

    // Cancelar el duelo — ambos reciben reembolso del entry fee
    _cancelDuel(duelId);
    emit CommitTimeoutClaimed(duelId, msg.sender);
}
```

**Anti-patrón:** delegar la detección de commit timeout al backend. El timeout DEBE ser reclamable
on-chain por el propio jugador, independientemente del worker.

## `_resolve` (RPS) y eventos

```solidity
function _resolve(uint256 duelId) internal {
    address p1 = _player1(duelId); address p2 = _player2(duelId);
    uint8 c1 = _commitments[duelId][p1].choice;
    uint8 c2 = _commitments[duelId][p2].choice;

    address winner;
    if (c1 == c2) {
        // Tie-break: prevrandao > blockhash en 2026.
        // En Ronin OP Stack L2, block.prevrandao proviene del RANDAO de L1 Ethereum.
        // El secuenciador tiene influencia limitada. Seguro para stakes bajos/medios.
        // Para stakes altos (>$1k por duelo): usar Ronin VRF en lugar de prevrandao.
        // Ver references/randomness-sources.md para análisis completo.
        winner = uint256(keccak256(abi.encodePacked(block.prevrandao, duelId))) % 2 == 0 ? p1 : p2;
    } else {
        winner = (c2 + 1) % 3 == c1 ? p1 : p2;
    }
    IVault(vault).resolveDuel(duelId, winner);
    emit DuelResolved(duelId, winner, c1, c2);
}

event CommitmentSubmitted(uint256 indexed duelId, address indexed player);
event BothCommitted(uint256 indexed duelId, uint256 revealDeadlineBlock);
event ChoiceRevealed(uint256 indexed duelId, address indexed player);
event DuelResolved(uint256 indexed duelId, address indexed winner, uint8 c1, uint8 c2);
event TimeoutClaimed(uint256 indexed duelId, address indexed winner);
event CommitTimeoutClaimed(uint256 indexed duelId, address indexed claimant);
```
