# CryptoDuels — Especificación del Proyecto

> Currency: verified against codebase 2026-09-16

CryptoDuels es una plataforma de duelos P2P en Ronin L2 (OP Stack). Los jugadores depositan USDC, se emparejan mediante matchmaking respaldado por Redis, compiten en juegos instantáneos (CoinFlip, Dice, Higher/Lower) resueltos mediante Ronin VRF, y juegos de habilidad (Chess, Pong) resueltos por el worker. El ganador se lleva 2× entrada − fee. La plataforma es un intermediario, no una casa.

### Recorrido del Jugador (Flujo de Duelo)

1. Conexión de billetera (Ronin / Waypoint keyless) → autenticación SIWE en WS
2. Depósito USDC → saldo registrado on-chain (fideicomiso Vault)
3. Selección de juego + nivel → unión a la cola de matchmaking
4. Contrincante emparejado → `createDuel()` tx firmada por la billetera del operador
5. Petición VRF → callback ~6s → `resolve()` on-chain → ganador acreditado
6. Retiro en cualquier momento (independiente del backend)

## Índice

| Documento | Contenido |
|-----------|-----------|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Diagrama de alto nivel, flujo de duelos, componentes, decisiones |
| [STACK.md](STACK.md) | Stack tecnológico, dependencias, estructura monorepo, versiones |
| [ECONOMY.md](ECONOMY.md) | Niveles, tarifas, distribuciones, proyecciones de costos |
| [GAMES.md](GAMES.md) | Tipos de juego, lógica de resolución, sistema de plugins, anti-cheat |
| [SECURITY.md](SECURITY.md) | Modelo de amenazas, invariantes, checklist de auditoría |
| [CONVENTIONS.md](CONVENTIONS.md) | Estándares y convenciones de codificación |
| [RONIN.md](RONIN.md) | Ecosistema Ronin, RPC, Gas, SDKs, subvenciones |
| [PHASES.md](PHASES.md) | Fases de implementación, hoja de ruta, checklist |
| [PRE-MAINNET-CHECKLIST.md](PRE-MAINNET-CHECKLIST.md) | Checklist de despliegue pre-mainnet |
| [security/threat-model.md](../security/threat-model.md) | Modelo de amenazas STRIDE |
| [compliance.md](../compliance.md) | Cumplimiento regulatorio (RGPD + CRA) |
| [dependencies.md](../dependencies.md) | Inventario y admisión de dependencias |
| [README.md](../README.md) | Descripción del proyecto, inicio rápido |
| [diagrams/README.html](../diagrams/README.html) | Diagramas de flujo (nuevo en este PR) |

---

*Este índice reemplaza al anterior SPEC.md monolítico con una descripción concisa e índice de enlaces. Todo el contenido profundo reside en los documentos enlazados.*