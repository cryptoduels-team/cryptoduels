# Operator Security Playbooks — Deep Reference

Detailed playbooks for operator wallet incidents and on-chain defense-in-depth.
Load this file only when responding to a key compromise event or designing on-chain rate limits in the Vault contract.

> Verificado: 2026-05-02 (block-time corregido 2026-05-21). Defense-in-depth model unchanged post Ronin L2 hardfork (12 mayo 2026). Ronin's deployed L2 block time is 2s (OP Stack default; the 100-200ms marketing target is not the live cadence), so per-block limits stay usable — a sliding window is still more robust against bursts (see `SKILL.md` § 17).

---

## 1. Key Compromise Playbook

If the operator private key is leaked or suspected compromised, execute this sequence immediately. Every minute of delay = more duels an attacker can create to drain funds or disrupt the platform.

### 1.1 Response Steps (in order)

| Step | Action | Who | Time |
|------|--------|-----|------|
| 1 | **PAUSE** — call `pause()` on Vault contract | Owner/multisig (NOT operator) | Immediate |
| 2 | **ROTATE** — deploy new operator EOA, call `setOperator(newAddress)` from owner | Owner/multisig | < 10 min |
| 3 | **AUDIT** — review all operator transactions in last 24h for anomalies | Dev team | < 1 hour |
| 4 | **RESUME** — update worker env with new key, redeploy, then `unpause()` | Owner/multisig | After step 3 |
| 5 | **POST-MORTEM** — determine how the key was leaked, fix root cause | Dev team | < 24 hours |

### 1.2 Critical Invariants

- `pause()` is callable by **owner**, NOT operator.
- `withdraw()` and `cancelDuel()` are NOT affected by pause — players can always exit.
- New operator must be set on-chain **before** old worker process stops. Overlap by ≥ 1 block confirmation to avoid lost in-flight txs.

### 1.3 Rotate Procedure

1. Generate new key offline (or rotate via KMS). Never echo to console / logs.
2. Fund new operator address with RON (gas + VRF reserve, ≥ 5 RON minimum).
3. Verify funding on-chain via explorer.
4. From owner/multisig: `vault.setOperator(newAddress)` — emits `OperatorRotated(oldOp, newOp)`.
5. Update worker env (`OPERATOR_PRIVATE_KEY`) and redeploy.
6. Confirm new worker is processing transactions (tail logs for `tx_sent` with new `from`).
7. Drain old operator: send remaining RON to treasury (do NOT leave funds on a compromised key).
8. Revoke old key from secrets store (Railway sealed var, KMS, etc.).

### 1.4 Audit Checklist

Look for:
- `createDuel` calls with unusual parameters (tier, gameType, players)
- Txs not matching Redis queue entries (off-protocol calls)
- Unusual gas spending (high `maxFeePerGas`, frequent RBF)
- Calls to admin functions (should be **zero** from operator — operator only calls `createDuel` and `resolveDuel`)
- Balance drained to unknown addresses

### 1.5 Post-Mortem Questions

- Was the key logged accidentally (Sentry breadcrumb, console.log, structured log field)?
- Was the Railway/CI secret accessed by unauthorized party (audit trail review)?
- Was the key in a git commit (even reverted — git history retains)?
- Was a dev machine compromised (malware, phishing, supply chain)?
- Was the Railway/Vault webhook signature validated end-to-end?

---

## 2. On-Chain Rate Limits

Backend rate limits (volume caps in `SKILL.md` § 10) are the **first line of defense**, but if the backend itself is compromised, they're useless. On-chain rate limits in the Vault contract are the **last resort** — defense-in-depth that works even when the operator key and backend are both compromised.

### 2.1 Contract-Level Parameters

| Parameter | Suggested Default (pre-L2) | Suggested Default (post-L2) | Purpose |
|-----------|----------------------------|------------------------------|---------|
| `maxDuelsPerBlock` | 5 | **30** (200ms blocks → similar tx/s) | Max `createDuel` calls per Ronin block |
| `maxDuelsPerWindow` | (n/a) | **150** per 5-second sliding window | Smooths spikes when blocks shrink |
| `maxTotalEscrowUSDC` | 50,000 USDC (50_000_000_000 raw) | 50,000 USDC | TVL cap — total USDC locked in active duels |

Post-L2 (2s blocks), per-block remains a usable unit, but a sliding window over N blocks smooths bursts better and survives a future cadence change. Both limits remain configurable via `onlyOwner` setters.

### 2.2 Implementation Pattern

In `CryptoDuelsVault.sol`:

```solidity
mapping(uint256 => uint16) private _duelsInBlock;
uint256 public totalEscrow;
uint16  public maxDuelsPerBlock;
uint256 public maxTotalEscrowUSDC;

function createDuel(/* ... */) external onlyOperator whenNotPaused {
    if (_duelsInBlock[block.number] >= maxDuelsPerBlock) revert RateLimitBlock();
    if (totalEscrow + duelEscrow > maxTotalEscrowUSDC)   revert TVLCapExceeded();
    _duelsInBlock[block.number] += 1;
    totalEscrow += duelEscrow;
    // ... rest
}

function _resolveDuel(/* ... */) internal {
    totalEscrow -= duelEscrow;
    // ... rest
}
```

Both limits configurable via `onlyOwner` setters with events: `RateLimitUpdated(uint16 newMax)`, `TVLCapUpdated(uint256 newCap)`.

### 2.3 Defense-in-Depth Layers

```
Layer 1: Backend rate limits (Redis counter, 100 tx/hour)     ← catches bugs
Layer 2: Operator wallet volume caps (SKILL.md § 10)           ← catches runaway loops
Layer 3: On-chain per-block + TVL limits (this section)        ← catches compromised backend/key
Layer 4: pause() from owner/multisig                           ← nuclear option
```

Each layer operates independently:
- A compromised backend bypasses Layer 1-2 but cannot bypass Layer 3-4.
- A compromised operator key bypasses Layer 1-3 but cannot bypass Layer 4 (owner-only).
- A compromised owner key bypasses everything — keep owner on a Gnosis Safe multisig (see `gnosis-safe-multisig` skill).

### 2.4 Tuning Guidance

- `maxDuelsPerBlock` should accommodate peak organic load × 2 (headroom) but cap runaway spam.
- Measure pre-L2: average duels/min during peak hours, divide by 20 (blocks/min) → set 3× that.
- Post-L2: 2s blocks = 30 blocks/min (OP Stack default, not the 100-200ms marketing target); re-measure peak load and consider a sliding window over ~5s (≈2-3 blocks) instead of a single block.
- `maxTotalEscrowUSDC` = max insured loss. Start at 50K USDC for MVP; raise as TVL audit confirms.

---

## 3. Cross-Reference

- Vault contract patterns and `setOperator()`: see `solidity-ronin` skill
- Multisig setup for owner/admin: see `gnosis-safe-multisig` skill
- Key storage tiers (env / KMS / HSM): see `SKILL.md` § 11
- Volume caps + Redis counter: see `SKILL.md` § 10
- Balance monitoring + EMERGENCY auto-pause: see `SKILL.md` § 9 + `references/balance-monitoring.md`
