# Saigon VRF coordinator — self-operated ECVRF oracle

Feature: implement ADR-0034. A self-operated coordinator on Saigon (same consumer
interface as mainnet, witnet ECVRF verifier, keeper oracle) with the vault upgraded to
point at it. Spec source: `docs/adr/0034-saigon-vrf-self-operated-coordinator.md`
(approved 2026-11-12, PR #1690). Blocked until that PR merges.

## Specs

- **S1** — "El VRF no puede tardar más de 60 segundos". End-to-end request→seed latency
  on Saigon must stay under 60 s (mainnet's measured p50 is ~10 s; our relayer adds a
  few seconds).
- **S2** — "lo mejor es la opción B, o algo que vaya para ese camino, porque
  indudablemente tenemos que usar el VRF de Mainnet, con esto ya tenemos la información
  de que está desatendido el de testnet". The randomness must be ECVRF-verified on
  chain against a committed oracle key hash — no `prevrandao`, no trust in a relayer
  for the seed value.
- **S3** — "Sigue siendo al azar. Nos resulta irrelevante que durante 10 minutos haya
  un resultado fijo. Lo importante es que es aleatorio y realmente verificable". Seed
  is per-request (verified from the coordinator source): no `duelId` mixing required.
- **S4** — Consumer interface unchanged: the vault keeps compiling against
  `IRoninVRFCoordinatorForConsumers` / `rawFulfillRandomSeed`; only the coordinator
  address moves (vault immutable → implementation upgrade via Safe/UUPS).
- **S5** — Player-funded fees per ADR-0022; the coordinator refunds the unused fee to
  `refundAddr` like the production coordinator does.
- **S6** — ADR-0033's settle ladder stays verbatim: the coordinator being alive removes
  the need for the fallback, not the backstop. The boot guard keeps applying.

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S2, S3 | contracts — `VRFCoordinator` (156 LoC): request registration with per-consumer nonce, `reqHash = keccak256(request fields)`, anti-replay, fee escrow + refund, `fulfillRandomSeed` verifying the ECVRF proof (Chainlink `VRF.sol`, vendorizado) against the committed key hash, callback `rawFulfillRandomSeed` | a172117a0 |
| T2 | S2 | contracts/test — **gating item**: Foundry test validating a REAL mainnet proof (extracted from a historical `fulfillRandomSeed` tx) against the witnet verifier; must pass before T1 is considered complete | — |
| T3 | S1, S5 | contracts/scripts — deploy script + Saigon deployment; oracle key generation with `keyHash` commitment at deploy; fee constants (0 service charge on testnet, real gas pass-through) | — |
| T4 | S1 | apps/worker — keeper oracle service: observe `RandomSeedRequested` on Saigon, produce the ECVRF proof off-chain with the oracle key, submit `fulfillRandomSeed` in-turn; bounded retries; structured logs (`action`, playerId, txHash) | — |
| T5 | S4, S6 | contracts — new vault implementation with the immutable coordinator pointing at the new address; `scheduleUpgrade`/`executeUpgrade` via Safe multisig (human confirmation) | — |
| T6 | S2 | packages/shared + apps/worker — update the Saigon coordinator constant in `addresses.ts` and the worker's `VRF_ADDRESS` (the `rpc-guards` VRF-coordinator-mismatch check must stay green after the switch); retire `TESTNET_VRF_ADDRESS`/`VRF_AUTO_FULFILL_QA` from the Saigon worker env | — |
| T7 | S1, S2, S6 | tests — unit/integration for T1; `INV-VRFIdempotency` extension (late/duplicate fulfill is a no-op); Saigon E2E: a real chance duel reaches `DuelResolved` end-to-end in < 60 s (S1 measured, not assumed) | — |
| T8 | S1, S2 | docs — `vrf-forensics.md` gains the new implementation address; `PRE-MAINNET-CHECKLIST` C11 (player-facing RON cost) and B13 premise update; memory consolidation | — |

Ordering: T2 gates T1 completion; T3 needs T1; T4 needs T3 (key) and T1; T5 needs T3;
T6 needs T5; T7 needs T4+T5+T6; T8 closes. Everything blocked until PR #1690 merges.

## Log

- **L1** (2026-11-12, verbatim): "crea un odd-task con el plan para esto. Solo el plan
  y te detienes"
- **L2** (2026-11-12, verbatim): "El VRF no puede tardar más de 60 segundos"
- **L3** (2026-11-12, verbatim): "Creo que lo mejor es la opción B, o algo que vaya
  para ese camino, porque indudablemente tenemos que usar el VRF de Mainnet, con esto
  ya tenemos la información de que está desatendido el de testnet. Simplemente,
  tenemos que adoptar mainnet, con el añadido de que para experimentar y probar en el
  proyecto, debemos verificar la forma más profesional y eficiente de tomar el vrf de
  mainnet en Saigon Testnet"
- **L4** (2026-11-12, verbatim): "Sigue siendo al azar. Nos resulta irrelevante que
  durante 10 minutos haya un resultado fijo. Lo importante es que es aleatorio y
  realmente verificable"
- **L5** (2026-11-12, investigación cerrada, obs. 6689 rev4): código verificado
  `RoninVRFCoordinator` @ `0x655264a20a23da85b616278e884a058cd164e277` (MIT) — semilla
  por petición (`keccak256(prefix, proof.gamma)`), arquitectura de red SLA, no beacon
  por periodo. La mezcla con `duelId` queda descartada (S3).
- **L6** (2026-11-12, merge): PR #1689 mezclado (squash `5b3a5c14b`); ADR-0033 y el
  runbook de forense viven ya en main. PR #1690 (ADR-0034) abierto y pendiente de
  merge — este plan no arranca hasta que entre.
- **L7** (2026-11-12, corrección de procedencia): el verificador NO es la librería
  publicada de witnet (API `verify`/`fastVerify` sobre draft-04) sino Chainlink
  `contracts/src/v0.8/VRF.sol` v2.0.0 (MIT, draft-irtf-cfrg-vrf-05), idéntico byte a
  byte al que Ronin despliega; vendorizado y probado contra una prueba REAL de
  mainnet (tx 0x5436dae1… → semilla 0x54b17009…14af1). ADR-0034 enmendado (7099e509e).
- **L10** (2026-11-12, T4b hecho, 131333fc5): servicio del keeper (`apps/worker/src/vrf/oracle-service.ts`, 397 LoC) — escucha `RandomSeedRequested`, re-chequea `fulfilled`, genera la prueba con el prover y envía `fulfillRandomSeed` con gas estimado (+20%; fallback 3.5M tras detectar que 500k revertiría en cadena: forge mide ~2.7M). Cableado mínimo en bootstrap (400 LoC exacto) vía `startVrfOracleIfConfigured`, env en `config/vrf-oracle.ts` + turbo.json. 7 tests; suite worker 3052 verde.
- **L9** (2026-11-12, T4a hecho, 2ca5bb573): prover TS (`apps/worker/src/vrf/prover.ts`) cross-validado — el test hardhat `VRFCoordinatorProver.test.ts` cumple una petición real con una prueba del prover y el verificador Solidity la acepta entregando keccak(3, gamma); known-answer contra el fixture de mainnet (0x54b17009…). Worker suite 3045 verde.
- **L8** (2026-11-12, T1 hecho, a172117a0): `VRFCoordinator` 156 LoC + ProofBuilder
  (prover ECVRF de test, aritmética jacobiana mod P y escalares mod N) + 11 tests
  end-to-end (anti-replay, binding proof↔reqHash, key equivocada, callback que
  revierte, fee mínima, autorización). Forge completo: 45/45 en 12 suites. Lecciones:
  el selector `requestRandomSeed(uint256,uint256,address,address)` está fijado por
  `VRFConsumer.sol:56`; el callback del consumidor va con calldata ABI real; la z
  del witness sigue la convención proyectiva del verificador. Deuda del subagente
  corregida: paridad de interfaz, gas accounting y calldata del callback.
