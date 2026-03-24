---
description: Backend worker conventions for Node.js WebSocket service
paths:
  - "apps/worker/**"
---

# Backend Worker Conventions

- Auth SIWE (EIP-4361). Mutex por jugador para operaciones criticas.
- Nonce queue para operator transactions. Reconstruir estado de duelos al arrancar.
- WS + HTTP en el mismo `process.env.PORT`. Heartbeat ping/pong cada 30s.
- Graceful shutdown: `drainingSeconds = 30` para conexiones activas.
- Upload validation: verificar por content signature (magic bytes), NEVER por extension de archivo.
- Log critico obligatorio para: deposits, withdrawals, duel creation/resolution, operator tx, fee collection. Formato structured (JSON) con `action`, `playerId`, `amount`, `txHash`, `timestamp`.
- Tests con Vitest 4.1+ (`vitest --pool=forks`).

## RPC Limits

- HTTP: 100/s, 140k/dia. WS: 10/s, 100 subs/dia. Produccion = provider dedicado.
- WS requiere API key — `X-API-Key` header.
