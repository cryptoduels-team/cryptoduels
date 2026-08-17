---
name: event-driven-architecture
description: Event-driven architecture patterns for CryptoDuels Node.js worker. Internal event bus (typed EventEmitter), domain events (DuelCreated, PlayerMatched, DuelResolved with typed payloads), CQRS lite (command vs query handler separation), event sourcing lite (reconstruct duel state from on-chain events at startup), pub/sub for side effects (WS notifications, state updates), cross-worker Redis pub/sub with instance-aware self-filtering and fail-closed degradation, and bridging blockchain events to domain events. Triggers on event bus, domain event, EventEmitter, emit, publish, subscribe, handler, CQRS, command, query, event sourcing, side effect, pub/sub, cross-worker, fail-closed, Redis pubsub, multi-instance, congestion, SLO alert, worker:broadcast, self-message filter. Trigger: cuando se diseña el flujo de eventos interno del worker
disable_model_invocation: false
allowed_tools:
  - Read Edit Write Glob Grep Bash
---

