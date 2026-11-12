# Saigon runs its own ECVRF coordinator, mirroring Ronin mainnet's architecture

A self-operated, verification-on-chain VRF coordinator replaces the dead testnet
oracle: same consumer interface as production, Chainlink ECVRF verifier (MIT), one
keeper-operated oracle key, and the ADR-0033 settle ladder as the liveness backstop.

## Context

Measured on 2026-11-12 (see `docs/runbooks/vrf-forensics.md` for the method):

- **Mainnet fulfills; Saigon does not.** The mainnet coordinator
  (`0x16a62a921e7fec5bf867ff5c805b662db757b778`) fulfilled **123 of 123** requests in
  ~2.2 hours with **p50 latency of 5 blocks (~10 s, max 6)**. The Saigon coordinator
  (`0xa60c1e07fa030e4b49eb54950adb298ab94dd312` — confirmed as the official address by
  `docs.roninchain.com/developers/tools/vrf`) received **5 requests over ~4.6 days and
  fulfilled zero**. The testnet oracle network is unmaintained; the director's SLA is
  ≤ 60 s, and mainnet's own behavior shows the design delivers ~10 s when operated.
- **The randomness model is per-request.** Read from the verified implementation
  (`RoninVRFCoordinator` at `0x655264a20a23da85b616278e884a058cd164e277`, solc 0.8.24,
  MIT, obtained via the explorer's verified-source API): each request carries a
  per-consumer `nonce` (`_requestNonce[consumer]++`), `reqHash = req.hash()` is unique
  per request, `_requireNotFulfilled` blocks replay, and the delivered seed is
  `keccak256(VRF_RANDOM_OUTPUT_HASH_PREFIX, proof.gamma)` — the ECVRF output of *that*
  request's proof. Every duel gets its own seed; no period-sharing exists. An earlier
  working hypothesis of a shared per-period seed was measured against the code and
  **retracted**.
- **The architecture is an SLA oracle network, not a periodic beacon.** Oracles take
  turns (`isOracleInturn`, `orderedKeyHashes`) fulfilling each request as it arrives —
  which is why fulfillment takes seconds and why the per-request fee (0.01 USD service
  charge + fulfillment gas) exists. The `ronin-random-beacon` repository documents a
  different component (validator rotation) and must not be read as the VRF spec.
- **Mainnet oracles cannot fulfill Saigon requests.** The ECVRF proof is bound to the
  request message (consumer, nonce, fees, ordered key hashes). Relaying mainnet seeds
  into Saigon would require trusting the relayer on the money path. Adopting "the VRF
  of mainnet" therefore means adopting its **architecture and contracts**, not its
  seeds.
- **The verifier is public and MIT-licensed.** The proof struct
  (`pk, gamma, c, s, seed, uWitness, cGammaWitness, sHashWitness, zInv`) and the
  verifier (`verifyVRFProof`, draft-irtf-cfrg-vrf-05, secp256k1) are Chainlink's
  `contracts/src/v0.8/VRF.sol` (tag v2.0.0, MIT), included verbatim in the
  coordinator's verified sources. Verified on 2026-11-12: the file Ronin ships is
  byte-for-byte identical to that upstream file, ignoring whitespace — **not** the
  witnet library, whose published API (`verify`/`fastVerify` over draft-04) is a
  different generation of the same suite. An on-chain verifier is therefore
  available without reconstructing Ronin's unpublished repositories.
- **ADR-0016's boundary is preserved.** That decision retired arbitrary operator seed
  injection and made the coordinator the only source of randomness. A self-operated
  oracle key stays inside it: the only seed source is a proof verified on chain
  against a committed key hash, never an operator-supplied value — and it stays
  testnet-only, exactly where ADR-0016's mainnet prohibition has always pointed.
- The vault consumes the coordinator through an immutable address
  (`contracts/contracts/vendor/VRFConsumer.sol`), so switching coordinators requires a
  vault implementation upgrade — the same procedure the proxy already supports.
- ADR-0022 keeps the randomness player-funded; ADR-0033 already guarantees that no
  chance duel can be left unresolved when the oracle is silent.

## Decision

We will deploy a self-operated VRF coordinator on Saigon that mirrors mainnet's
architecture, and upgrade the vault to point at it. Saigon only; mainnet keeps the
canonical coordinator unchanged.

1. **Minimal coordinator, identical consumer surface.** A new `VRFCoordinator`
   (~150 LoC, ours) implementing `IRoninVRFCoordinatorForConsumers`:
   `requestRandomSeed(callbackGasLimit, gasPrice, consumer, refundAddress)` with
   `msg.sender == consumer`, a per-consumer nonce, `reqHash = keccak256(request
   fields)`, and `rawFulfillRandomSeed(reqHash, seed)` back to the consumer. The vault
   and every other consumer keep compiling unchanged; only the address moves.
2. **Verification on chain.** `fulfillRandomSeed(req, proof)` verifies the ECVRF
   proof (Chainlink's MIT verifier, the exact file the verified `RoninVRFCoordinator`
   runs — see `contracts/contracts/vendor/VRF.sol`) against a
   committed oracle key hash, requires the request to be open and unfulfilled
   (per-request anti-replay), and pays the fulfiller from the request's fee. The seed
   delivered is the ECVRF output — unpredictable by the requester, unverifiable to
   fake, and computable by no one before fulfillment. The relayer cannot choose or
   alter the outcome; it can only withhold it, which is a liveness failure, not a
   fairness one.
3. **One keeper-operated oracle key.** The fulfillment relayer is the existing keeper
   identity: observe `RandomSeedRequested`, produce the ECVRF proof off-chain with the
   oracle key, submit on Saigon. Target latency: seconds, matching the measured
   mainnet behavior. The key hash is committed at deploy time so consumers can verify
   which key may serve requests.
4. **Player-funded fees, mirroring mainnet's structure** (ADR-0022): a small constant
   service charge plus fulfillment gas, collected at request time and paid out at
   fulfillment, remainder refunded to `refundAddr`. On testnet the service charge may
   be zero while the gas pass-through stays real, so the cost path is exercised.
5. **Vault upgrade.** A new vault implementation whose `_vrfCoordinator` immutable
   points at the new coordinator, deployed through the existing UUPS procedure
   (`scheduleUpgrade`/`executeUpgrade`, Safe multisig). No storage migration: the
   coordinator address is an immutable, set in the new implementation's constructor.
6. **ADR-0033's settle ladder stays exactly as shipped.** With a live oracle the
   ladder normally resolves through the VRF callback; the blockhash fallback and the
   expiration refund remain the backstop for a dead keeper. The boot guard
   (`FALLBACK_MIN_AGE + FALLBACK_REVEAL_DISTANCE >= duelExpirationBlocks`) keeps
   applying.

Phase 2, deferred: mainnet adopts none of this — mainnet uses the canonical
coordinator operated by Ronin's oracle network, with our ladder as backstop.

## Consequences

- **Positive**: chance duels on Saigon resolve in seconds with cryptographically
  verifiable randomness; no dependency on Ronin's testnet operations (0 fulfillments
  in 4.6 days measured before this decision); the consumer interface is unchanged, so
  the vault, worker and frontend need no protocol change; the fallback ladder of
  ADR-0033 and the forensics runbook keep working verbatim; the fee path of ADR-0022
  is exercised for real.
- **Negative**: a new contract on the money-adjacent path must be written, tested and
  verified (invariant `INV-VRFIdempotency` extends to the new coordinator); randomness
  liveness on testnet is concentrated in one keeper key — a withholding oracle cannot
  bias the outcome but can stall duels into the fallback ladder; the vault upgrade is
  a proxy operation on fund-handling code and follows the multisig/timelock procedure;
  we pay the fulfillment gas on testnet.
- **Trade-off**: we buy testnet independence with a centralized oracle key. Mainnet
  never gets this design: there the decentralized oracle network is the point, and
  this coordinator exists to keep the testnet honest and fast until that network
  serves Saigon again.

## Alternatives considered

- **Wait for Ronin to re-serve Saigon**: rejected — zero fulfillments across 4.6 days
  of measurements; outside our control; the product cannot gate on it (the director's
  SLA is 60 s, mainnet's own design delivers ~10 s when operated).
- **Relay mainnet seeds into a Saigon bridge without verification**: rejected — the
  ECVRF proof is bound to the mainnet request message, so it cannot verify a Saigon
  request; accepting a relayed number puts a trusted third party inside the fund
  resolution path, which contradicts the "verifiable" requirement the director set.
- **`TestnetVRFCoordinator` (`block.prevrandao`) as the primary oracle**: rejected as
  primary — the contract itself documents that `prevrandao` is not cryptographically
  verifiable; it remains in the tree only as emergency machinery, and the ADR-0033
  blockhash ladder already covers the emergency case permissionlessly.
- **Mix the seed with `duelId` before resolving** (`keccak256(seed, duelId)`):
  considered and declined by the director (2026-11-12) after the per-request seed was
  confirmed from verified source — the delivered seed is already unique per request.
  It stays documented as a zero-cost hardening if a future coordinator ever returns a
  shared value.
- **Cross-chain light client verifying mainnet on Saigon**: deferred — correct but
  disproportionate for testnet; revisit only if the coordinator ever needs mainnet
  attestation itself.

> Affects `docs/product/PRE-MAINNET-CHECKLIST.md` items **B13** (runbook premise gains
> the self-operated coordinator; `vrf-forensics.md` gains the implementation address
> once deployed), **C11** (the player-facing RON cost display must reflect the
> coordinator's fee structure) and **D4** (already closed by ADR-0033; this decision
> removes the remaining testnet dependency that motivated it). Mainnet checklist items
> are unaffected: mainnet keeps the canonical coordinator.
