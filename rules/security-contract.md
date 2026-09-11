# Smart Contract / On-Chain Security

> Part of CryptoDuels GGA rules — see GGA-rules.md

> Reglas Solidity compartidas (custom errors, initialize()/UUPS, TransparentProxy, block.timestamp como randomness, approve allowance, checks-effects-interactions, re-verify balances, ACTIVE en VRF callback, emit events) viven en la sección [Solidity (Ronin)](#solidity-ronin) — aquí solo las específicas de Security.

REJECT if:
- Commit-reveal: VRF requested before choice committed (BLOCKER — player can choose after seeing seed)
- Commit-reveal: missing ``revealed`` flag — enables replay attack (BLOCKER)
- UUPS upgrade without ``_authorizeUpgrade`` checking ``onlyOwner`` (BLOCKER)
- UUPS upgrade path lacks 2-step ownership transfer — if using `Ownable`, must use `Ownable2Step`; if using `AccessControl`, `DEFAULT_ADMIN_ROLE` must be managed by a multisig or custom 2-step role transfer contract (BLOCKER)
- Business logic invariants (balance sum, inDuel consistency, fee exactness) without fuzz/property-based tests (BLOCKER — $486M Klever incident)
- Front-runnable window between state transition and fund resolution
- ``initialize()`` callable after deployment — missing ``_disableInitializers()`` in constructor (BLOCKER)
- Functions moving funds or changing state without explicit access control modifier (BLOCKER — Gala Games $216M)
- Unbounded loops in state-mutating functions — gas griefing / DoS

REQUIRE:
- Gas stipend for external calls: use ``.call{value:...}``, never ``.transfer()``／``.send()`` (2300 gas too low)
- Timelock on UUPS upgrades for mainnet (minimum 24h — allows reaction to compromised key)
- Every admin function must have explicit ``onlyOwner`` or ``AccessControl`` role check
- Formal invariants documented and fuzz-tested: ``sum(balances) + sum(escrows) == vault.balanceOf()``