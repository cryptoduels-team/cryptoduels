---
title: Common Pitfalls
impact: MEDIUM
tags: logging, anti-patterns, pitfalls
---

## Common Pitfalls

**Impact: MEDIUM**

Avoid these anti-patterns that undermine your logging effectiveness.

### Pitfall 1: Too Many Log Lines Per Request

Emitting multiple log lines per request creates noise without value. These scattered logs cannot be efficiently queried.

**Incorrect:**

```typescript
app.post('/checkout', async (c) => {
  console.log('Received checkout request');                    // Line 1
  console.log(`User ID: ${c.get('userId')}`);                  // Line 2
  const user = await getUser(c.get('userId'));
  console.log(`User fetched: ${user.email}`);                  // Line 3
  const cart = await getCart(user.id);
  console.log(`Cart fetched: ${cart.items.length} items`);     // Line 4
  const payment = await processPayment(cart);
  console.log(`Payment processed: ${payment.status}`);         // Line 5
  console.log('Checkout completed successfully');              // Line 6
  return c.json({ orderId: payment.orderId });
});
// 6 log lines per request = noise
```

**Correct:**

```typescript
// Single wide event with everything
const wideEvent = {
  method: 'POST',
  path: '/checkout',
  user: { id: user.id, email: user.email },
  cart: { item_count: cart.items.length, total: cart.total },
  payment: { status: payment.status, order_id: payment.orderId },
  status_code: 200,
  duration_ms: 1247,
};
```

### Pitfall 2: Not Designing for Unknown Unknowns

Traditional logging captures "known unknowns" - issues you anticipated. But production bugs are often "unknown unknowns" - issues you never predicted. Wide events with rich context enable investigating issues you didn't anticipate.

**Incorrect:**

```typescript
// Logging only for anticipated issues
app.post('/articles', async (c) => {
  const article = await createArticle(c.req.body, user);
  if (!article.published) {
    console.log('Article created but not published');  // Anticipated issue
  }
  return c.json({ article });
});

// Bug: "Users on free trial can't see their articles"
// Your logs say: "Article created successfully" ✓
// But you have NO visibility into:
// - Which users are affected (free trial? all?)
// - What subscription plans see this issue
// - When it started
```

**Correct:**

```typescript
// Wide event captures everything
wideEvent.user = {
  id: user.id,
  subscription: user.subscription,
  trial: user.trial,
  trial_expiration: user.trialExpiration,
};

wideEvent.article = {
  id: article.id,
  published: article.published,  // Captured even though we didn't anticipate the bug
};

// Now you can query: WHERE article.published = false GROUP BY user.trial
// Result: 95% of unpublished articles are from trial users!
```

### Pitfall 3: Missing Request Correlation

Without request IDs propagated across services, you cannot trace a request's journey.

**Incorrect:**

```typescript
// Service A logs
{ message: 'Order created', order_id: 'ord_123' }

// Service B logs
{ message: 'Inventory reserved', items: 3 }

// No way to connect these two events!
```

**Correct:**

```typescript
// Both services include the same request_id
{ request_id: 'req_abc', message: 'Order created', order_id: 'ord_123' }
{ request_id: 'req_abc', message: 'Inventory reserved', items: 3 }

// Query: WHERE request_id = 'req_abc' shows the full flow
```

### Pitfall 4: Raw `console.error(JSON.stringify(...))` scattered across the codebase (CryptoDuels — added 2026-05-10)

When every callsite assembles its own structured payload inline, the log shape drifts. Detected in PR-5d / R3 of `enterprise-review` on `refactor/pong-matchmaking-effects`: 9+ inline `console.error(JSON.stringify({ action: '<scope>:<event>', ...fields }))` callsites across `chess`, `pong`, `matchmaking`. Each one independently decides whether to coerce non-finite numbers, whether to include a stack, whether to flatten BigInt — and they end up inconsistent.

**Why it bites in CryptoDuels specifically:**

- The project rule says `BigInt → string` in JSON serialization (USDC amounts, on-chain ids). A free-form `JSON.stringify({ amount: someBigInt })` throws — silently broken telemetry the day a numeric field is widened to bigint.
- `JSON.stringify` coerces `NaN` and `Infinity` to `null`. Physics/timer crashes log non-finite values and the resulting payload erases exactly the symptom that triggered the crash.
- Without a central helper there is no single place to add timestamp injection, log-level routing, or the eventual Sentry / observability hook.

**Incorrect (current pattern in the codebase):**

```ts
console.error(
  JSON.stringify({
    action: 'pong:loop_crash',
    error: err instanceof Error ? err.message : String(err),
    score: { p1: s.score.p1, p2: s.score.p2 },
    ball: { x: s.ball.x, y: s.ball.y },          // NaN → null silently
    amount: someBigIntField,                      // throws on serialize
  }),
);
```

**Correct (target pattern — promote to a helper per domain):**

```ts
import { chessLog, pongLog, matchmakingLog } from '@/shared/lib/domain-log';

// safeNum, BigInt replacer, timestamp, severity all owned by the helper:
pongLog.error('loop_crash', { error: err, score: s.score, ball: s.ball });
chessLog.error('contract_drift', { field: 'reason', received: input });
```

**Rule of thumb**: structured wide events go through `wsLog` / a domain logger, never raw `console.error(JSON.stringify(...))`. The existing `wsLog` (in `apps/web/src/ws/lib/ws-log.ts`) is the precedent — the next refactor should generalize to per-domain wrappers and migrate the 9+ callsites surfaced in PR-5d.
