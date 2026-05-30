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

> **Lazy-load rule**: Self-contained. Cross-reference `add-game` solo para el game type registry
> y deploy/swap. Lee `add-game/references/rps-example.md` solo para contrastar con VRF-instant.
>
> **Referencias locales** (leer según necesidad):
> - `references/contract-template.md` — contrato completo con todos los métodos
> - `references/randomness-sources.md` — análisis prevrandao vs Ronin VRF 2026
> - `references/edge-cases.md` — salt recovery, single-commit timeout, gas del segundo revealer
> - `references/rps-commit-reveal-example.md` — gameType 4 config completa

> Verificado: 2026-05-30. Ronin mainnet completó migración a OP Stack L2 el 12 mayo 2026.
> **Delta 2026-05 (Q2 refresh)**: `msg.sender` en commitment hash (anti-replay), block time 2s
> confirmado post-migración, `block.prevrandao` proviene del RANDAO de L1 Ethereum en OP Stack
> (secuenciador tiene influencia limitada — usar Ronin VRF para stakes > $1k), confirmadas
> direcciones Ronin VRF mainnet/Saigon, EIP-7702 (Prague) aún no disponible en Ronin (Cancun),
> entry fee = mecanismo deposit-forfeit (last-revealer attack mitigado de forma nativa),
> SWC-120 referenciado, claimCommitTimeout requerido como segundo timeout.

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
  salt     = crypto.getRandomValues(32 bytes)              // off-chain
  hash     = keccak256(msg.sender, duelId, choice, salt)  // off-chain
  tx       = commitChoice(duelId, hash)                    // on-chain
  Contrato almacena hash; cuando AMBOS committearon → activa deadline de reveal

Fase 2 — Reveal (solo cuando ambos han committeado):
  tx       = revealChoice(duelId, choice, salt)           // on-chain
  Contrato verifica keccak256(msg.sender, duelId, choice, salt) == storedHash
  Segundo reveal → resolución automática
```

**Cuándo usar commit-reveal vs VRF-instant:**

| Criterio | VRF-instant | Commit-reveal |
|----------|-------------|---------------|
| Jugador NO elige | Sí (CoinFlip, Dice) | No |
| Jugador SÍ elige | No | Sí (RPS, futuro) |
| Gas por duelo | 1 tx VRF | 4 tx (2 commit + 2 reveal) |
| Griefing risk | Ninguno | Alto — requiere timeout |
| Timing | ~6s | Minutos (espera oponente) |

---

## 2. Contrato: `CommitRevealResolver.sol`

> Contrato completo en `references/contract-template.md`.

### Firmas públicas

| Función | Quién llama | Cuándo |
|---------|-------------|--------|
| `commitChoice(duelId, commitment)` | Jugador | Fase commit |
| `revealChoice(duelId, choice, salt)` | Jugador | Ambos committearon |
| `claimTimeout(duelId)` | Cualquiera | Reveal deadline expirado, uno no reveló |
| `claimCommitTimeout(duelId)` | Jugador que committeó | Commit deadline expirado, oponente no committeó |

### Constantes clave (Ronin post-OP Stack, 2s/bloque)

```solidity
uint256 public constant REVEAL_DEADLINE_BLOCKS  = 150; // ~5min a 2s/bloque
uint256 public constant COMMIT_DEADLINE_BLOCKS  = 150; // ~5min a 2s/bloque
uint256 public constant MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL = 2; // bloquea same-tx
uint8   public constant MAX_CHOICE = 2; // 0=Rock 1=Paper 2=Scissors
```

> **Regla crítica**: recalcular SIEMPRE desde la cadena viva al deploy.
> El target de marketing de Ronin era 100-200ms (15x vs L1) — la cadencia DESPLEGADA es 2s.
> No copiar constantes de docs legacy con block time 3s.

### Fórmula canónica de commitment (2026)

```solidity
// Off-chain (frontend y backend) generan:
bytes32 commitment = keccak256(abi.encodePacked(msg.sender, duelId, choice, salt));

// El contrato verifica con msg.sender en revealChoice.
// CRÍTICO: msg.sender previene replay cross-player (sin él, otro jugador copia tu hash).
// duelId previene replay cross-duelo.
// SIEMPRE encodePacked con tipos fijos — NO abi.encode (padding en bytes32).
```

### Tie-break en empate

```solidity
// En Ronin OP Stack L2, block.prevrandao proviene del RANDAO del beacon L1 de Ethereum.
// El secuenciador tiene influencia limitada (~1 bit). Seguro para stakes bajos/medios.
// Para entry fee > $1.000: usar Ronin VRF. Ver references/randomness-sources.md.
winner = uint256(keccak256(abi.encodePacked(block.prevrandao, duelId))) % 2 == 0 ? p1 : p2;
```

### Integración Vault

Mismo `setGameResolver(address)` que VRF-instant. La diferencia es que el Vault NO llama VRF —
el resolver llama `vault.resolveDuel(duelId, winner)` directamente.

---

## 3. Seguridad

| Vector | Mitigación | Ref |
|--------|------------|-----|
| Salt débil — 3 opciones brute-forceables | Salt 32 bytes `crypto.getRandomValues`. Sin salt: solo 3 hashes posibles | — |
| Replay cross-duelo | `duelId` en el hash | Fórmula canónica |
| Replay cross-player (commitment copy) | `msg.sender` en el hash. Sin esto: otro jugador copia tu hash del evento | Fórmula canónica |
| Front-running del reveal | Fase reveal abre solo cuando AMBOS han committeado | — |
| **Last-revealer / selective abort** (SWC-120 adyacente) | En 2 jugadores, el entry fee ES el depósito-forfeit: quien no revela pierde el entry fee por timeout. El last-revealer no puede mejorar resultado conociendo la elección ya revealed — hay 3 opciones, no puede calcular ganancia. | — |
| Griefing — perdedor no revela | `claimTimeout` tras `REVEAL_DEADLINE_BLOCKS` | contract-template.md |
| Griefing — oponente no commitea | `claimCommitTimeout` tras `COMMIT_DEADLINE_BLOCKS` | contract-template.md |
| Same-tx commit+reveal (smart contract) | `MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL = 2` | — |
| Double-commit | `if (c.hash != 0) revert AlreadyCommitted()` | — |
| Choice fuera de rango | `if (choice > MAX_CHOICE) revert InvalidChoice()` | — |
| Tie-break manipulable | `block.prevrandao` (EIP-4399) de L1 via OP Stack. Ronin VRF para stakes altos | randomness-sources.md |
| Gas segundo revealer | Documentar en UX; EIP-7702 (Prague) pendiente en Ronin | edge-cases.md |
| DoS lock de fondos | AMBOS timeouts (commit + reveal) implementados. Sin uno de los dos = griefing trivial | — |
| Weak randomness (SWC-120) | Salt 256 bits off-chain protege la ELECCIÓN (commit). Tie-break (empate): solo `prevrandao` — salt ya consumido. Aceptable low-stake: influencia secuenciador ≈1 bit | [swcregistry.io/SWC-120](https://swcregistry.io/docs/SWC-120/) |

> **Nota last-revealer attack**: Commit-Reveal² (arxiv 2504.03936) mitiga el last-revealer en
> beacons con N validadores via randomización del orden de reveal. Para CryptoDuels 1v1, el entry
> fee ya actúa como stake-forfeit (patrón recomendado por la literatura 2025). El last-revealer no
> puede mejorar su resultado en RPS viendo la elección revealed del oponente — habría comprometido
> su propia elección antes. Commit-Reveal² es overkill para 2 jugadores.

> **Heurística entropy**: salt < 128 bits = INSEGURO. NUNCA usar `Math.random()` (32 bits en V8).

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
Emite `reveal:timeout-warning` cuando `blocksRemaining <= 20` (~40s en Ronin, a 2s/bloque).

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

// Ronin post-OP Stack (mayo 2026): block time 2s medido en mainnet + Saigon.
// El target marketing era 100-200ms — la cadencia DESPLEGADA es 2s.
// Leer siempre desde env; no hardcodear.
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
  player: `0x${string}`,    // CRÍTICO: msg.sender on-chain. Sin esto: commitment portable.
  duelId: bigint,
  choice: number,
  salt: `0x${string}`,
): `0x${string}` {
  return keccak256(
    encodePacked(["address", "uint256", "uint8", "bytes32"], [player, duelId, choice, salt]),
  );
}

// Salt persiste en localStorage entre commit y reveal; limpiar tras resolución.
export const saveSalt  = (duelId: string, salt: string) => localStorage.setItem(`cr-salt-${duelId}`, salt);
export const loadSalt  = (duelId: string): string | null => localStorage.getItem(`cr-salt-${duelId}`);
export const clearSalt = (duelId: string) => localStorage.removeItem(`cr-salt-${duelId}`);
```

> Ver `references/edge-cases.md` para salt recovery y gas del segundo revealer.
> Cross-ref: `frontend-web3` para escritura on-chain con Wagmi v2.

---

## 6. GamePlugin Interface

`interpretResult(seed: bigint)` no aplica a commit-reveal (no hay seed VRF). Ver
`references/rps-commit-reveal-example.md` para la interfaz completa `CommitRevealPlugin`
y el config de gameType 4.

---

## 7. Checklist Pre-Deploy

- [ ] Salt 32 bytes via `crypto.getRandomValues` (nunca `Math.random`). Entropía mínima 256 bits
- [ ] `msg.sender` + `duelId` ambos en el commitment hash (anti-replay cross-player y cross-duelo)
- [ ] `MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL >= 2` bloques (anti same-tx commit+reveal)
- [ ] `REVEAL_DEADLINE_BLOCKS` y `COMMIT_DEADLINE_BLOCKS` calculados para block time REAL del entorno
- [ ] `choice > MAX_CHOICE` revierte con `InvalidChoice`
- [ ] `claimTimeout` (reveal phase) **y** `claimCommitTimeout` (commit phase) ambos implementados
- [ ] Deadline en bloques, no timestamp (timestamps manipulables ±15s por proposer)
- [ ] Tie-break usa `block.prevrandao`, NO `blockhash` (blockhash expira en ~256 bloques)
- [ ] Para entry fee > $1.000: tie-break con Ronin VRF en lugar de prevrandao
- [ ] Todos los eventos emitidos (CommitmentSubmitted, BothCommitted, ChoiceRevealed, DuelResolved, TimeoutClaimed, CommitTimeoutClaimed)
- [ ] `determineWinner` produce resultados idénticos al contrato (test los 9 pares RPS)
- [ ] Salt limpiado de localStorage tras resolución (`clearSalt(duelId)`)
- [ ] Frontend lee `BLOCK_TIME_MS` desde env, NO hardcodea 3000ms ni 200ms

---

## 8. Alternativas Modernas (2026) — cuándo NO usar commit-reveal classic

| Patrón | Aplicable a CryptoDuels | Tradeoff |
|--------|-------------------------|----------|
| **Commit-Reveal² (arxiv 2504.03936)** | No — pensado para N validators/beacons | Mitiga last-revealer vía randomización del orden. Overkill para 1v1 |
| **Encrypted mempools (Shutter)** | No disponible en Ronin todavía | Elimina front-running sin gas duplicado. Requiere infra de keypers |
| **VRF directo** | Sí, para juegos sin elección (CoinFlip, Dice) | Patrón del MVP — usar `add-game`, no esta skill |
| **ZK proofs de la elección** | No — gas y complejidad no justificados | Privacidad cripto-grade pero ~300k gas + circuit work |
| **Ronin VRF para tie-break** | Sí para entry fee > $1.000 | Costo 0.01 USD/request en RON. Ver `references/randomness-sources.md` |

**Regla:** para CryptoDuels (USDC entry fee bajo-medio, duelos 1v1 instantáneos), commit-reveal
classic con las mitigaciones de este doc es la opción correcta. Considerar alternativas SOLO si:
- Entry fee supera $1.000 por duelo → Ronin VRF para tie-break
- Ronin integra encrypted mempools nativos → reevaluar
- Juegos N>2 jugadores → rediseñar con commit-reveal² o threshold
- EIP-7702 activado en Ronin (Prague, pendiente a mayo 2026) → backend puede pagar gas del reveal

> **Nota EIP-7702**: Ronin está en hardfork **Cancun** a mayo 2026. Prague (EIP-7702) aún no
> desplegado. El segundo revealer sigue necesitando RON para el gas.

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
| `references/contract-template.md` | Contrato completo con todos los métodos |
| `references/randomness-sources.md` | prevrandao vs Ronin VRF, direcciones VRF, SWC-120 |
| `references/edge-cases.md` | Salt recovery, single-commit timeout, gas del segundo revealer |
| `references/rps-commit-reveal-example.md` | CommitRevealPlugin interface + gameType 4 config |
