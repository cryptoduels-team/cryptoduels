# Balance Monitoring & Volume Caps — Implementation Reference

> Only load this file when implementing the balance monitor service or volume cap logic.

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
const VRF_FEE_PER_DUEL = parseEther('0.01'); // ~0.01 RON per VRF request (verify on-chain)

async function checkVrfRunway() {
  const vaultBalance = await publicClient.getBalance({ address: VAULT_ADDRESS });
  const pendingDuels = await redis.scard('duels:pending_vrf');
  const reserveNeeded = VRF_FEE_PER_DUEL * BigInt(pendingDuels + 10); // +10 buffer
  if (vaultBalance < reserveNeeded) {
    logger.warn({ vaultBalance: formatEther(vaultBalance), reserveNeeded: formatEther(reserveNeeded) },
      'Vault RON may not cover pending VRF fees');
  }
}
```

## Projected Runway

```typescript
function calculateRunwayHours(balance: bigint, avgGasCost: bigint, txPerHour: number): number {
  if (txPerHour === 0 || avgGasCost === 0n) return Infinity;
  const totalCostPerHour = avgGasCost * BigInt(Math.ceil(txPerHour));
  return Number(balance / totalCostPerHour);
}
```

## Volume Cap (Redis Counter with TTL)

```typescript
const VOLUME_CAP_KEY = 'operator:createDuel:count';
const MAX_CREATE_DUEL_PER_HOUR = Number(process.env.MAX_CREATE_DUEL_PER_HOUR ?? 100);
const VOLUME_CAP_WARNING_PCT = 0.8;

async function checkAndIncrementVolumeCap(): Promise<boolean> {
  const count = await redis.incr(VOLUME_CAP_KEY);
  if (count === 1) {
    await redis.expire(VOLUME_CAP_KEY, 3600); // 1 hour TTL
  }

  if (count > MAX_CREATE_DUEL_PER_HOUR) {
    logger.error({ count, cap: MAX_CREATE_DUEL_PER_HOUR }, 'Volume cap exceeded');
    errorReport.captureMessage(`Volume cap exceeded: ${count}/${MAX_CREATE_DUEL_PER_HOUR}`, 'error');
    await webhookAlert({ tier: 'CRITICAL', source: 'volume-cap', balance: `${count}/${MAX_CREATE_DUEL_PER_HOUR}` });
    return false; // caller must NOT send the transaction
  }

  if (count === Math.ceil(MAX_CREATE_DUEL_PER_HOUR * VOLUME_CAP_WARNING_PCT)) {
    logger.warn({ count, cap: MAX_CREATE_DUEL_PER_HOUR }, 'Volume cap 80% reached');
    errorReport.captureMessage(`Volume cap warning: ${count}/${MAX_CREATE_DUEL_PER_HOUR} (80%)`, 'warning');
  }

  metrics.gauge('operator.volume_cap_usage', count / MAX_CREATE_DUEL_PER_HOUR);
  return true;
}
```

## Environment Variables

```bash
# .env (apps/worker)
MAX_CREATE_DUEL_PER_HOUR=100
VOLUME_CAP_WARNING_PCT=80
ALERT_WEBHOOK_URL=https://events.pagerduty.com/v2/enqueue
PAGERDUTY_ROUTING_KEY=<sealed>
```
