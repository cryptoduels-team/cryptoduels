# Dependencias — Registro de admisión

> **Clase: F (ficha técnica)**

| Paquete | Versión | Pin | Alcance | Restricciones | Fecha |
|---------|---------|-----|---------|---------------|-------|
| `effect` | `4.0.0-rc.115` | exact (sin caret) | infra del worker (F1: resiliencia RPC solo) | límite de aislamiento: effect-rpc-layer.ts solo; revisión Q3/Q4 2026 cuando 4.0 sea estable; proximidad con fondos: solo lectura, no la billetera del operador | 2026-09-16 |
| `pino` | `^10.3.1` | caret (minor/patch auto) | logger del worker (E: logging estructurado, W3.1) | no fund-adjacent; solo diagnostico; 12 transitivos (pinojs org / well-known); ADR-0012 | 2026-10-01 |
| `tgrep` | `1.0.5` | exact (binario de release) | herramientas de agente (búsqueda de código, nivel máquina) | no es un paquete de workspace: CLI en PATH en ~/.cargo/bin/tgrep.exe; actualizaciones manuales; verificar SHA-256 vía digest del activo de GitHub en la actualización (checksums.txt del upstream omite activos de Windows); .tgrep/ gitignored; ADR-0010 | 2026-09-10 |

## Excepciones de seguridad (transitivas)

| Paquete | Versión | Advisory | Camino | Decisión | Revisión |
|---------|---------|----------|--------|----------|----------|
| `adm-zip` | `0.6.1` (resuelto) | GHSA-vwc7-r8mq-g2x9 (moderado) | `contracts` > `hardhat@3.16.0` (+ hardhat-deploy, hardhat-viem, node-test-runner) | **RESUELTO — ninguna excepción vigente**: la sobrescritura `adm-zip >=0.6.1` en `pnpm-workspace.yaml` resuelve 0.6.1, la primera versión parcheada. El texto anterior afirmaba que no existía versión parcheada; eso era incorrecto. Se mantiene como registro de auditoría. | 2026-09-16 |
| `tgrep` | `1.0.5` | exact (binario de release) | herramientas de agente (búsqueda de código, nivel máquina) | no es un paquete de workspace: CLI en PATH en ~/.cargo/bin/tgrep.exe; actualizaciones manuales; verificar SHA-256 vía digest del activo de GitHub en la actualización (checksums.txt del upstream omite activos de Windows); .tgrep/ gitignored; ADR-0010 | 2026-09-10 |