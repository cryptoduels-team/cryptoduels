# Balance Monitoring & Volume Caps — Implementation Reference

> Only load this file when implementing the balance monitor service or volume cap logic.
>
> Updated 2026-11-17: the shipped implementations are `apps/worker/src/operator/balance-monitor.ts` (4 tiers, 60 s `setInterval`, debounced, no `watchBlocks`) and `volume-cap.ts` (one Lua script, fail-closed). The snippets below are for the parts **not implemented yet** — webhook alerts, error-tracking wiring, dashboard gauges — plus the corrected constants. Anything here that contradicts `SKILL.md` § 9–10 is stale; the code wins.

## Balance Check Service

```typescript
import { parseEther, formatEther } from 'viem';
// Error tracking import (vendor-agnostic)

const BALANCE_CHECK_INTERVAL = 60_000; // 60s

const THRESHOLDS = {
  operator: {
    WARNING:   parseEther('5'),
    CRITICAL:  parseEther('1'),
    EMERGENCY: parseEther('0.1'),
  },
  vault: {
    WARNING:   parseEther('2'),
    CRITICAL:  parseEther('0.5'),
    EMERGENCY: parseEther('0.1'),
  },
} as const;

type AlertTier = 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'EMERGENCY';

function classifyBalance(balance: bigint, thresholds: typeof THRESHOLDS.operator): AlertTier {
  if (balance < thresholds.EMERGENCY) return 'EMERGENCY';
  if (balance < thresholds.CRITICAL) return 'CRITICAL';
  if (balance < thresholds.WARNING) return 'WARNING';
  return 'HEALTHY';
}

async function checkOperatorBalance() {
  const [operatorBalance, vaultBalance] = await Promise.all([
    publicClient.getBalance({ address: OPERATOR_ADDRESS }),
    publicClient.getBalance({ address: VAULT_ADDRESS }),
  ]);
  metrics.gauge('operator.ron_balance', Number(formatEther(operatorBalance)));
  metrics.gauge('vault.ron_balance', Number(formatEther(vaultBalance)));
  await evaluateThresholds(operatorBalance, vaultBalance);
}

async function evaluateThresholds(operatorBal: bigint, vaultBal: bigint) {
  const opTier = classifyBalance(operatorBal, THRESHOLDS.operator);
  const vaultTier = classifyBalance(vaultBal, THRESHOLDS.vault);

  // Operator alerts
  if (opTier === 'EMERGENCY') {
    await pauseMatchmaking('EMERGENCY_LOW_RON');
    errorReport.captureException(new Error(`EMERGENCY: operator RON ${formatEther(operatorBal)}`));
    await webhookAlert({ tier: 'EMERGENCY', source: 'operator', balance: formatEther(operatorBal) });
  } else if (opTier === 'CRITICAL') {
    errorReport.captureMessage(`CRITICAL: operator RON ${formatEther(operatorBal)}`, 'error');
    await webhookAlert({ tier: 'CRITICAL', source: 'operator', balance: formatEther(operatorBal) });
  } else if (opTier === 'WARNING') {
    errorReport.captureMessage(`WARNING: operator RON ${formatEther(operatorBal)}`, 'warning');
  }

  // Vault VRF reserve alerts (same pattern)
  if (vaultTier !== 'HEALTHY') {
    const level = vaultTier === 'EMERGENCY' ? 'fatal' : vaultTier === 'CRITICAL' ? 'error' : 'warning';
    errorReport.captureMessage(`${vaultTier}: vault VRF reserve ${formatEther(vaultBal)}`, level);
    if (vaultTier !== 'WARNING') {
      await webhookAlert({ tier: vaultTier, source: 'vault', balance: formatEther(vaultBal) });
    }
  }
}

setInterval(checkOperatorBalance, BALANCE_CHECK_INTERVAL);
```

## Webhook Alert (PagerDuty Events API v2)

```typescript
async function webhookAlert(payload: { tier: string; source: string; balance: string }) {
  await fetch(process.env.ALERT_WEBHOOK_URL!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      routing_key: process.env.PAGERDUTY_ROUTING_KEY,
      event_action: 'trigger',
      payload: {
        summary: `[${payload.tier}] ${payload.source} RON balance: ${payload.balance}`,
        severity: payload.tier === 'EMERGENCY' ? 'critical' : 'error',
        source: 'cryptoduels-worker',
        component: payload.source,
        custom_details: payload,
      },
    }),
  });
}
```

## VRF Reserve Check

```typescript
// Measured, not guessed: median of four real fulfilments on Saigon, 2026-11-16.
// docs/runbooks/vrf-fee-calibration.md — re-measure after any fulfilment-path change.
const MEASURED_FULFILMENT_COST_WEI = parseEther('0.002226');

export function servableDuels(balanceWei: bigint, costWei = MEASURED_FULFILMENT_COST_WEI): number {
  if (costWei <= 0n || balanceWei <= 0n) return 0;   // never divide by zero in a periodic check
  return Number(balanceWei / costWei);
}

// pendingVrf is the in-memory map in duels/state.ts — there is NO Redis set `duels:pending_vrf`.
const reserveNeeded = MEASURED_FULFILMENT_COST_WEI * BigInt(duelState.pendingVrfCount + 10);
if (vaultBalance < reserveNeeded) {
  logger.warn({ vaultBalance: formatEther(vaultBalance),
                reserveNeeded: formatEther(reserveNeeded) },
    'Vault RON may not cover pending VRF fees');
}
```

At the measured cost, 1 RON ≈ 450 fulfilments and 0.1 RON ≈ 45 — that is the arithmetic behind the EMERGENCY tier (`SKILL.md` § 9.2), not a "~0.01 RON per request" estimate.

## Projected Runway

```typescript
function calculateRunwayHours(balance: bigint, avgGasCost: bigint, txPerHour: number): number {
  if (txPerHour === 0 || avgGasCost === 0n) return Infinity;
  const totalCostPerHour = avgGasCost * BigInt(Math.ceil(txPerHour));
  return Number(balance / totalCostPerHour);
}
```

## Volume Cap (Redis Counter with TTL)

What ships is `volume-cap.ts`; the shape below is the same policy, written out. Note the differences from any older copy of this file: **one Lua script** (INCR + EXPIRE cannot race across instances), the counter is `cryptoduels:operator:createDuel:count`, TTL carries jitter, and Redis failure is **fail-closed**.

```typescript
const LUA_SCRIPT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return c
`;

class VolumeCap {
  constructor(private redis: Redis, private cfg = { maxPerHour: 100, warningPct: 80 }) {}

  async checkAndIncrement() {
    let count: number;
    try {
      count = await this.redis.eval(LUA_SCRIPT, 1, COUNTER_KEY, withJitter(3600)) as number;
    } catch (err) {
      logger.error('volume_cap:redis_eval_failed', { error: String(err) });
      return { allowed: false, count: 0, reason: 'DEGRADED' };   // ADR 0008: fail-closed
    }
    // evaluateVolume is pure: cap → CAP_EXCEEDED, >= warningPct → WARNING, else allowed
    return evaluateVolume(count, this.cfg);
  }
}
```

Only ids prefixed `createDuel:` are capped; cancels and resolutions never are.

## Environment Variables

**None of these exist today** — `MAX_CREATE_DUEL_PER_HOUR`, `VOLUME_CAP_WARNING_PCT`, `ALERT_WEBHOOK_URL` and `PAGERDUTY_ROUTING_KEY` appear nowhere in `apps/worker/src`. The cap is a constructor default (`new VolumeCap(redis)` → 100/hour, 80% warning), so changing it is a deploy. Adding the env vars is the obvious first step if ops needs to move the cap during an incident.

```bash
# NOT IMPLEMENTED — proposal only
MAX_CREATE_DUEL_PER_HOUR=100
VOLUME_CAP_WARNING_PCT=80
ALERT_WEBHOOK_URL=https://events.pagerduty.com/v2/enqueue
PAGERDUTY_ROUTING_KEY=<sealed>
```
