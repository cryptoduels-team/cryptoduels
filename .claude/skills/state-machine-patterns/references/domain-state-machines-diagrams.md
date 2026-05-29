# Domain State Machines — Mermaid Diagrams

> Diagramas visuales de las 3 máquinas definidas en [`domain-state-machines.md`](domain-state-machines.md).
> Definitions, guards, side effects y anti-patterns en el archivo principal.

---

## Mermaid Diagrams

### Verification

```mermaid
stateDiagram-v2
  [*] --> pending : duel matched
  pending --> optimistic : WS result
  pending --> verified : chain event (WS late/lost)
  pending --> timeout : VRF_TIMEOUT_MS elapsed
  optimistic --> verified : DuelResolved event
  optimistic --> discrepancy : WS ≠ chain
  optimistic --> timeout : no chain event
  verified --> finalized : 3+ confirmations
  finalized --> [*]
  discrepancy --> [*]
  timeout --> [*]
```

### Commit-Reveal

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> selecting : duel starts
  selecting --> committing : choice made
  committing --> committed : tx confirmed
  committed --> waiting_opponent : stored on-chain
  waiting_opponent --> revealing : BothCommitted event
  waiting_opponent --> commit_timeout : COMMIT_DEADLINE_BLOCKS passed
  revealing --> revealed : reveal tx confirmed
  revealing --> salt_lost : salt missing from localStorage
  revealed --> resolving : opponent also revealed
  revealed --> reveal_timeout : REVEAL_DEADLINE_BLOCKS passed
  resolving --> resolved : DuelResolved event
  resolved --> [*]
  commit_timeout --> [*]
  reveal_timeout --> [*]
  salt_lost --> [*]
```

### Matchmaking Queue

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> joining : player clicks "Join"
  joining --> queued : WS ack
  joining --> join_failed : guard rejected
  queued --> matched : ZPOPMIN pair
  queued --> leaving : player clicks "Leave"
  queued --> disconnected : WS close
  queued --> queue_timeout : tier timeout elapsed
  matched --> creating_duel : operator submits tx
  creating_duel --> in_duel : DuelCreated event
  creating_duel --> queued : tx failed (rollback)
  in_duel --> idle : duel resolved/cancelled
  leaving --> idle
  disconnected --> grace_period : start timer
  grace_period --> restored : reconnect within 5s
  grace_period --> removed : timer expired
  restored --> queued
  removed --> idle
  queue_timeout --> idle
  join_failed --> idle
```
