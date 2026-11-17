# Operator Security Playbooks — Deep Reference

Detailed playbooks for operator wallet incidents and on-chain defense-in-depth.
Load this file only when responding to a key compromise event or designing on-chain rate limits in the Vault contract.

> Verificado: 2026-11-17 contra `contracts/contracts/*.sol`. No hay `setOperator()`: el rol operador es `OPERATOR_ROLE` (AccessControl). El modelo de defensa en profundidad cambió respecto a la versión 2026-05-02 de este archivo, que asumía un setter inexistente y unos límites on-chain que no están desplegados.

---

## 1. Key Compromise Playbook

If the operator private key is leaked or suspected compromised, execute this sequence immediately. Every minute of delay = more duels an attacker can create to drain funds or disrupt the platform.

### 1.1 Response Steps (in order)

| Step | Action | Who | Time |
|------|--------|-----|------|
| 1 | **PAUSE** — `pause()` on the Vault (`whenNotPaused` blocks `createDuel`) | `DEFAULT_ADMIN_ROLE` (Safe, NOT the worker) | Immediate |
| 2 | **REVOKE** — `revokeRole(OPERATOR_ROLE, compromised)` | `DEFAULT_ADMIN_ROLE` | < 2 min after the pause tx |
| 3 | **ROTATE** — new EOA + `grantRole(OPERATOR_ROLE, newAddress)`, update the worker env | `DEFAULT_ADMIN_ROLE` + deploy | < 10 min |
| 4 | **AUDIT** — review all operator transactions in the last 24h | Dev team | < 1 hour |
| 5 | **DRIVE OUT THE GAS** — sweep RON off the compromised EOA to treasury | Dev team | same hour |
| 6 | **RESUME** — `unpause()` once the new operator signs correctly | `DEFAULT_ADMIN_ROLE` | after step 4 |
| 7 | **POST-MORTEM** | Dev team | < 24 hours |

`disableOperatorDuelCreation()` exists and is **permanent** (`operatorDuelCreationDisabled = true`, no setter back). It is the last containment step, not the first: it retires operator-created duels for the life of the proxy. Prefer `revokeRole` unless the key is actively creating duels after revocation (which would mean the revoke tx has not landed — verify it before escalating).

### 1.2 Critical Invariants

- `pause()`, `unpause()`, `disableOperatorDuelCreation()` are `DEFAULT_ADMIN_ROLE` only — never the operator.
- `withdraw()` and `cancelDuel()` are **not** `whenNotPaused`: players can always exit, even with the Vault paused and the operator compromised.
- `emergencyCancel` is `onlyRole(OPERATOR_ROLE)` and requires `block.number >= createdBlock + emergencyTimeoutBlocks` (floor 75 blocks ≈ 150 s at ~2 s/block). A compromised key cannot cancel a fresh duel.
- Grant the new operator **before** revoking the old one when the worker is already up; a window with no `OPERATOR_ROLE` holder means no `createDuel`, no `requestDuelSeed` and no `emergencyCancel`.
- An L2 receipt (~2 s) is inclusion, not finality (~12 min on L1). Wait for the receipt (`confirmations: 2`) and verify with `hasRole(OPERATOR_ROLE, addr)` — there is no `OperatorRotated` event to subscribe to.

### 1.3 Rotate Procedure

1. Generate the new key offline (or rotate via KMS). Never echo it to console or logs.
2. Fund the new operator with RON (gas + VRF reserve, ≥ 5 RON to land in HEALTHY).
3. Verify the funding on-chain.
4. From `DEFAULT_ADMIN_ROLE` (Safe): `grantRole(OPERATOR_ROLE, newAddress)`.
5. Update the worker env (`OPERATOR_PRIVATE_KEY`) and redeploy.
6. Confirm the new worker signs: logs `operator:account` with the new address and `nonce:sent` entries appear.
7. `revokeRole(OPERATOR_ROLE, oldAddress)`.
8. Sweep the old EOA's RON to treasury, then revoke the key in the secrets store.

Verification after step 7: `hasRole(OPERATOR_ROLE, new) == true`, `hasRole(OPERATOR_ROLE, old) == false`. There is no event for this in the repo's ABI — read the role mapping.

### 1.4 Audit Checklist

Look for:
- `createDuel` calls with unusual parameters (tier, gameType, players)
- Txs not matching Redis queue entries (off-protocol calls)
- Unusual gas spending (high `maxFeePerGas`, frequent RBF)
- Calls to admin functions (`pause`, `grantRole`, `revokeRole`, `disableOperatorDuelCreation`) — should be **zero** from the operator EOA
- Balance drained to unknown addresses

### 1.5 Post-Mortem Questions

- Was the key logged accidentally (error tracking breadcrumb, console.log, structured log field)?
- Was the Railway/CI secret accessed by unauthorized party (audit trail review)?
- Was the key in a git commit (even reverted — git history retains)?
- Was a dev machine compromised (malware, phishing, supply chain)?
- Was the Railway/Vault webhook signature validated end-to-end?

---

## 2. On-Chain Rate Limits — Proposal, Not Deployed Code

Backend rate limits (`SKILL.md` § 10) are the first line of defense. **The Vault has no per-block or TVL limit today**: `maxDuelsPerBlock` and `maxTotalEscrowUSDC` do not exist in `contracts/contracts/*.sol`. What exists and what it does:

| Layer | Mechanism | Who can act |
|---|---|---|
| L1 | Backend volume cap (100 createDuel/h, fail-closed on Redis) | worker |
| L2 | `OPERATOR_ROLE` gates `createDuel`, `requestDuelSeed`, `resolveSkillDraw`, `emergencyCancel` | AccessControl |
| L3 | `pause()` blocks `createDuel`; player exits stay available | `DEFAULT_ADMIN_ROLE` |
| L4 | `revokeRole(OPERATOR_ROLE, key)` — instant, reversible containment | `DEFAULT_ADMIN_ROLE` |
| L5 | `disableOperatorDuelCreation()` — permanent, irreversible | `DEFAULT_ADMIN_ROLE` |
| Guard | `emergencyTimeoutBlocks` ∈ [75, 6000] blocks (≈150 s to ~3.3 h at ~2 s/block) | admin-tunable |

A compromised operator keeps L2 authority until you revoke it. That is the containment step; everything else is escalation.

### 2.1 If you actually need an on-chain cap

Write it as an ADR first (`write-adr`), not as code in a review. Design notes for the proposal:

| Parameter | Suggested | Why |
|-----------|-----------|------|
| `maxDuelsPerBlock` | start at 3× measured peak duels/min ÷ 30 blocks/min | At ~2 s/block, a per-block unit is a 2 s window — coarser than the old 3 s sidechain block, not finer |
| `maxTotalEscrowUSDC` | 50 000 USDC (50_000_000_000 raw) | Max insured loss while audits are fresh |

Post-L2 arithmetic: 5 duels/block would be ~2.5 tx/s, which is already beyond what a single sequential signer can sustain (`SKILL.md` § 3 § 12). Set the cap from the measured send rate, not from a "blocks are fast now" assumption.

### 2.2 Implementation sketch (NOT in the repo)

```solidity
mapping(uint256 => uint16) private _duelsInBlock;
uint256 public totalEscrow;
uint16  public maxDuelsPerBlock;
uint256 public maxTotalEscrowUSDC;

function createDuel(/* ... */) external onlyRole(OPERATOR_ROLE) whenNotPaused nonReentrant {
    if (_duelsInBlock[block.number] >= maxDuelsPerBlock) revert RateLimitBlock();
    if (totalEscrow + duelEscrow > maxTotalEscrowUSDC)   revert TVLCapExceeded();
    _duelsInBlock[block.number] += 1;
    totalEscrow += duelEscrow;
    // ... rest
}
```

If this ships: bound it from the admin path with an event (`RateLimitUpdated`), never an unbounded setter, and `resolve`/`cancel` must decrement `totalEscrow` on every path that releases escrow.

### 2.3 Defense-in-Depth Layers (as deployed)

```
Layer 1: Backend volume cap (Redis counter, 100 createDuel/hour)   ← catches bugs
Layer 2: OPERATOR_ROLE gates every operator entry point            ← catches a random EOA
Layer 3: pause() + player exits that stay open                      ← stops new duels, not exits
Layer 4: revokeRole(OPERATOR_ROLE, key)                            ← containment
Layer 5: disableOperatorDuelCreation() (permanent)                 ← last resort
```

- A compromised backend keeps L2 authority until you revoke — L1 is the only layer it cannot argue with, and it fails open when Redis is down.
- A compromised operator key is contained by L4; without L4 it can keep `createDuel`ing, bounded only by its RON balance.
- A compromised `DEFAULT_ADMIN_ROLE` bypasses everything — keep it on a Gnosis Safe (see `gnosis-safe-multisig`).

### 2.4 Tuning Guidance (when the cap exists)

- `maxDuelsPerBlock` should accommodate peak organic load × 2 but cap runaway spam.
- Derive it from the signer's measured send rate: at ~2 s/block and one sequential signer, the realistic ceiling is single-digit duels per block, not 30.
- `maxTotalEscrowUSDC` = max insured loss. Start at 50K USDC for MVP; raise as the audit surface matures.

---

## 3. Cross-Reference

- Role management (`grantRole`/`revokeRole` on `OPERATOR_ROLE`): see `solidity-ronin` skill
- Multisig setup for `DEFAULT_ADMIN_ROLE`: see `gnosis-safe-multisig` skill
- Key storage tiers (env / KMS / HSM): see `SKILL.md` § 11
- Volume caps + Redis counter: see `SKILL.md` § 10
- Balance monitoring + EMERGENCY auto-pause: see `SKILL.md` § 9 + `references/balance-monitoring.md`
