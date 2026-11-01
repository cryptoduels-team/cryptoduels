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
| `tgrep` | `1.0.5` | exact (binario de release) | herramientas de agente (búsqueda de código, nivel máquina) | no es un paquete de workspace: CLI en PATH en ~/.cargo/bin/tgrep.exe; actualizaciones manuales; verificar SHA-256 vía digest del activo de GitHub en la actualización (checksums.txt del upstream omite activos de Windows); .tgrep/ gitignored; ADR-0010 | 2026-09-10 || `zod` | `4.6.7` (resuelto) | GHSA-mrhx-c7xc-m3w5 (alto) | `.deepsec` > `deepsec@2.0.10` > `@vercel/sandbox@1.10.2` (pin exacto `3.24.4`) | **RESUELTO — ninguna excepción vigente**: override `zod >=4.6.6`. `@vercel/sandbox` 1.x es la última de su rama y sigue clavada en zod 3; solo la 3.x migró a zod 4, y `deepsec@2.x` declara `^1.9.0`. Verificado: `pnpm audit` limpio, `deepsec scan` completa 550 archivos en 10,6 s e `@vercel/sandbox` importa con zod 4. Riesgo residual: la etapa de IA (`deepsec process`) no se puede ejercitar sin token, así que ese camino concreto queda sin probar | 2026-11-01 |
| `minimatch` | `11.0.1` (resuelto) | GHSA-g3hv-75wg-m249 (moderado) | `.deepsec` > `deepsec@2.0.10` (declara `^10.0.0`; la rama 10.x no tiene parche) | **RESUELTO con excepción temporal de madurez** en `scripts/hooks/dependency-exceptions.txt`: 11.0.1 tenía 5 días al aplicarse. Retirar la entrada el 2026-11-03 | 2026-11-01 |
| `qs` | `6.16.1` (resuelto) | GHSA-6pq8-jhm2-2vcw (moderado) | `.deepsec` > `express@5.2.1`, `express-rate-limit@8.7.0` | **RESUELTO**: pin mínimo parcheado, sin flotar a 6.16.2 (tenía 5 días al aplicarse) | 2026-11-01 |
| `ip-address` | `10.7.5` (resuelto) | GHSA-rxp7-6hxx-x8q5 (moderado) | `.deepsec` > `express-rate-limit@8.7.0` | **RESUELTO**: override `>=10.7.4` | 2026-11-01 |
| `fast-uri` | `4.2.3` (resuelto) | GHSA-w74x-v6f9-j3xg, GHSA-xhq7-xmqj-769h, GHSA-wjr9-j795-jxcr, GHSA-333x-w4r6-6crp (2 moderados, 2 bajos) | `.deepsec` > `ajv@8.20.0` | **RESUELTO**: override `>=4.2.3` | 2026-11-01 |
