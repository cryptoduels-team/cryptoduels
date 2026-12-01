# Version Evidence — SIWE / auth stack

Bloque de evidencia movido desde `SKILL.md` (2026-11-17). El pin y su consecuencia estan en `SKILL.md` §2; aqui van las fuentes primarias y el detalle.

> Verificado: 2026-11-24 — repo pin `viem 2.57.16` exacto, `jose 6.2.15` exacto, `ws ^8.23.0` en apps/worker (`8.22.2` en contracts), `ioredis ^6`; latest: viem 2.58.4, jose 6.2.17, ws 8.23.0. Hardening SIWE de viem 2.57.18 (`#5440` nonce<8/`version != 1`, `#5468` zero address), el fix de `generateSiweNonce` en 2.58.0 (`#5543`) y las tres hardenings SIWE de 2.58.1–3 (`#5580` requestId newline, `#5609` CR/LF/U+2028/U+2029 en statements + DoS cuadratico, `#5621` scheme https por defecto): el pin 2.57.16 NO los tiene. jose 6.2.16–6.2.17 exponen opciones invalidas y rechazan `maxTokenAge` negativo; `KeyImportOptions` existe desde v6.0.0 (no hay rename en 6.2.13). ws 8.23.0 fija el ping-flood memory-exhaustion DoS (`ace7248f`) y anade `maxPendingAutoPongs`. ERC-1271 Final, ERC-6492 **Final + `Requires: EIP-1271`**, EIP-7702 **Final** (mainnet Pectra), EIP-4361 movida a **ERC-4361** (Final; canonica en ethereum/ercs). Waypoint→Stash: deadline 2026-09-30 vencido, docs ya redirigen a Privy. SIWE standalone: `spruceid/siwe` → `signinwithethereum/siwe@4.2.1` (no nos afecta, usamos `viem/siwe`). EIP-7702 no esta en Ronin.

## viem — pin exacto `2.57.16` (5 `package.json`; latest 2.58.4)

El pin exacto (sin caret) es deliberado: un solo viem en el grafo y ABI en paridad. Subirlo es PR propio (el salto 2.56→2.57 ya esta hecho). Fuente de versiones: <https://github.com/wevm/viem/releases> · changelog: <https://github.com/wevm/viem/blob/main/src/CHANGELOG.md>

**Hardening SIWE que el pin 2.57.16 AUN NO tiene** — entro en **2.57.18** (2026-11-11):

- `validateSiweMessage` / `verifySiweMessage` ahora rechazan nonce de menos de 8 caracteres alfanumericos y `version` distinta de `1` (EIP-4361). <https://github.com/wevm/viem/pull/5440>
- `verifySiweMessage` / `verifyHash` / `verifyMessage` / `verifyTypedData` devuelven `false` para la zero address y para firmas cuya recuperacion ECDSA falla. <https://github.com/wevm/viem/pull/5468>

**Impacto real hasta que se suba el pin:**

- **Zero address: ya cubierto.** `apps/worker/src/auth/siwe.ts` cierra el gate con `address.toLowerCase() !== ZERO_ADDRESS` (invariante `INV-NoBypass`, property test `siwe.property.test.ts`). El bump lo mueve a la libreria — defense in depth, no un agujero abierto.
- **`version`: gap real y gratis de cerrar.** El gate `wellFormed` comprueba presencia (`!!fields.version`), no valor: con 2.57.16 un `Version: 2` firmado por la wallet pasa. No es explotable (nonce single-use + domain/URI/chainId/expiration siguen atados) pero anade `fields.version === '1'` o sube a `>= 2.57.18`.
- **`nonce`: irrelevante en la practica.** El nonce lo genera el server (`randomBytes(16).toString('hex')`, 32 hex) y se compara con `safeCompare`.

Coste en el hot path: cero. El camino SIWE corre **una vez por conexion WS** (no por mensaje), asi que un `eth_call` extra ahi no se multiplica por el trafico de duelos.

**2.58.0 (2026-11-17):** `generateSiweNonce` paso a `crypto.getRandomValues` porque nonces consecutivos compartian **95 de sus 96 caracteres**. Regla del repo: nunca uses `generateSiweNonce` — usa `randomBytes(16)` como `apps/worker/src/auth/nonce.ts`. <https://github.com/wevm/viem/pull/5543>

**Hardenings SIWE 2.58.1–2.58.3 (2026-11-19 → 2026-11-20)** — motivo honesto para bump `>= 2.58.3` en el PR propio:

- **2.58.1 `#5580`**: `createSiweMessage` ya no acepta `requestId` con salto de linea (permitia inyectar campos como `Resources` en el mensaje firmado); ahora lanza `SiweInvalidMessageFieldError`. <https://github.com/wevm/viem/pull/5580>
- **2.58.2 `#5609`**: `parseSiweMessage`/`createSiweMessage` rechazan CR, LF, U+2028 y U+2029 en statements y anclan el sufijo parseado al inicio de linea — inputs largos ya no tardan tiempo cuadratico (DoS de CPU). Es la unica de las tres que toca el hot path del worker (parse de mensajes recibidos) hasta el bump. <https://github.com/wevm/viem/pull/5609>
- **2.58.3 `#5621`**: `validateSiweMessage` asume `https` cuando el mensaje omite el scheme, per ERC-4361 (la ABNF actual hace el scheme opcional). <https://github.com/wevm/viem/pull/5621>

**2.58.4 (2026-11-21):** patches de `viem/op-stack` y Celo — sin impacto en SIWE/auth. <https://github.com/wevm/viem/releases>

**Nota estructural (sin cambio de API):** el modulo `verifySiweMessage` se movio de `src/siwe/verify.ts` a `src/actions/siwe/verifySiweMessage.ts`; su JSDoc declara compatibilidad con Smart Contract Accounts via ERC-6492 y rutea la verificacion por `verifyHash`. El export publico `viem/siwe` no cambia. <https://github.com/wevm/viem/blob/main/src/actions/siwe/verifySiweMessage.ts>

**Cita canonica SIWE:** la spec es hoy **ERC-4361** (Final) en <https://github.com/ethereum/ercs/blob/master/ERCS/erc-4361.md>; el stub `EIPS/eip-4361.md` marca "Moved". EIP-7702: estado **Final** (<https://github.com/ethereum/EIPs/blob/master/EIPS/eip-7702.md>).

## ws — `^8.23.0` en apps/worker (pin `8.22.2` en contracts)

**8.23.0 (2026-11-12):** memory-exhaustion DoS remoto — un peer malicioso inunda con Ping frames mientras para la lectura y fuerza al server a bufferizar los Pong automaticos hasta OOM; fix `ace7248f` + nueva opcion `maxPendingAutoPongs` para acotarlos. Afecta directo a `apps/worker` (WS publico): por eso el worker ya subio a `^8.23.0`. <https://github.com/websockets/ws/releases/tag/8.23.0>

Security fixes de 8.22.0 (permessage-deflate y fragment counter): `references/auth-runtime-state.md` §5.

## jose — pin exacto `6.2.15` (latest 6.2.17)

AES-GCM perf + dedup de imports JWKS. Deltas desde el pin (no hay breaking para nuestra config):

- **6.2.16**: expone las opciones invalidas en JWS/JWE generales en vez de fallar sin contexto (<https://github.com/panva/jose/pull/920>).
- **6.2.17**: rechaza `maxTokenAge` negativo; 6.2.15 ya rechazaba `cacheDuration` y `clockTolerance` negativos (<https://github.com/panva/jose/compare/v6.2.16...v6.2.17>).

CryptoDuels no usa valores negativos → sin break. Fuente: <https://github.com/panva/jose/blob/main/CHANGELOG.md>

## Paquete standalone `spruceid/siwe`: migración confirmada (no nos afecta)

El paquete standalone `siwe` (npm, latest 3.0.0, mantenedor `skgbafa`/`w4ll3`, ultimo publish 2025-01-21) corresponde al repositorio `spruceid/siwe` (archived? no, pero sin pushes desde 2025-05-30, 1122 ★). La comunidad migró el repositorio a una nueva organización:

| Repo | Estado |
|------|--------|
| `spruceid/siwe` | Estancado — ultimo push 2025-05-30, sin maintainer activo |
| `signinwithethereum/siwe` | Activo — push 2026-09-01, homepage `siwe.xyz`, 11 ★ |

npm: `@signinwithethereum/siwe` latest 4.2.1 (pub 2026-09-01), depende de `@signinwithethereum/siwe-parser` 4.2.1. Autor: **Ethereum Identity Foundation**. License: Apache-2.0. Peer deps: viem `^2.7.0` / ethers `^5.7.0 || ^6.13.0`.

Nueva API (confirmada via README): `configure(await createConfig(rpcUrl))` + `SiweMessage.verify(params, opts)` → `{ success, data, error }`. README: <https://github.com/signinwithethereum/siwe/blob/main/packages/siwe/README.md>

**CryptoDuels no depende de este paquete.** Usamos `viem/siwe` directamente (`verifySiweMessage`, `parseSiweMessage`), sin importación del standalone. La migracion del standalone no afecta a CryptoDuels.
