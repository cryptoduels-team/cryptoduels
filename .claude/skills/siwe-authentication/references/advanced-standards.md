# SIWE Advanced Standards — EIP-7702, ERC-1271, ERC-6492, ERC-7715/7710

> Verificado: 2026-05-29

Standards adyacentes a SIWE que afectan signature verification, smart wallet support, and delegated permissions. Carga este archivo cuando audites smart wallet support, integres Safe/Waypoint, o evalúes session keys.

---

## 1. ERC-1271 — Smart Contract Signature Verification

`isValidSignature(bytes32 _hash, bytes memory _signature) returns (bytes4)` debe devolver el magic value `0x1626ba7e` cuando la firma es válida.

### Reglas de implementación

- MUST NOT modificar estado (previene gasToken minting y similares).
- MUST permitir external calls (necesario para multisig flows con on-chain checks).
- El `_hash` ya viene hasheado — los contratos pueden esperar hashing custom (EIP-712), por eso se pasa `bytes32` y no la mensaje raw.

### Detección EOA vs Contract

Antes de verificar, el verifier debe saber si la dirección es contract o EOA:

```typescript
const code = await publicClient.getCode({ address });
const isContract = code !== undefined && code !== "0x";

if (isContract) {
  // Llamar isValidSignature en el contrato
} else {
  // ecrecover sobre EIP-191 (personal_sign)
}
```

> **viem ya hace esto internamente.** `publicClient.verifySiweMessage(...)` detecta automáticamente y rutea EOA vs contract. No reimplementes esta lógica.

### Casos de uso

- Gnosis Safe / Safe{Wallet} — multisig
- Smart wallets con social recovery
- Off-chain orderbook signatures (DEXes)
- SIWE para contract accounts

### Limitaciones / overhead

| Issue | Detalle | Mitigación |
|-------|---------|-----------|
| Doble RPC call | `getCode` + `eth_call` para `isValidSignature` | viem cachea internamente; usa PublicClient con `cacheTime` |
| Counterfactual wallets (no deployed) | `getCode` devuelve `0x` → fallback a EOA → fallo | Usar ERC-6492 (sección 2) |
| CAIP-74 (signature type annotation) | Propuesto para evitar contract code check, NOT widely adopted | Ignorar — backward-incompatible |

---

## 2. ERC-6492 — Counterfactual Smart Wallet Signatures

Resuelve el problema de **smart wallets aún no desplegadas** (counterfactual). Una smart wallet puede firmar válidamente antes de su despliegue on-chain — ERC-6492 hace que esa firma sea verificable.

### Cómo funciona

La firma se envuelve con un magic suffix:

```
signature || abi.encode(factoryAddress, factoryCalldata, originalSignature) || 0x6492649264926492649264926492649264926492649264926492649264926492
```

El verifier:

1. Detecta el magic suffix `0x6492...`
2. Si la wallet no existe on-chain, simula el deployment via `factoryAddress.call(factoryCalldata)` en un context efímero
3. Llama `isValidSignature` sobre la wallet "simulada"
4. Devuelve resultado

### Status en viem

`viem` soporta ERC-6492 transparentemente desde versiones recientes:

```typescript
const valid = await publicClient.verifyMessage({
  address: smartWalletAddress, // counterfactual OK
  message,
  signature, // wrapped 6492 signature
});
```

`verifySiweMessage` también lo soporta — no requiere flags explícitos.

### Para CryptoDuels

| Caso | ¿Aplica? | Acción |
|------|----------|--------|
| Ronin Wallet (EOA) | NO | ECDSA estándar |
| Waypoint (smart account) | Eventualmente | viem maneja transparentemente |
| Safe ya desplegado | NO 6492 — solo ERC-1271 | viem maneja |
| Safe pre-deployment SIWE | SÍ | viem maneja, pero requiere factory params en signature wrapping (Safe SDK lo hace) |

> **Regla:** No filtres signatures por longitud/formato — un wrapper 6492 puede ser de tamaño variable. Confía en `verifySiweMessage`.

---

## 3. EIP-7702 — Set EOA Code (Pectra, May 2025)

Permite a una EOA delegar temporalmente su ejecución a un smart contract via Type 4 transaction. El campo `code` del EOA se setea a un delegation marker (`0xef0100 || contractAddress`) por la duración de la tx, luego revierte.

### Implicaciones para SIWE

| Concern | Impacto | Mitigación |
|---------|---------|-----------|
| Address signing unchanged | EOA sigue siendo la misma dirección con EIP-7702 — session binding preservado | Ninguna — `verifySiweMessage` ya maneja |
| Signature type may vary | Si EOA tiene delegation activa, verificación puede rutear vía ERC-1271 (`eth_call`) en lugar de `ecrecover` | `verifySiweMessage` auto-detecta |
| Session key delegation | EIP-7702 permite session keys delegadas que pueden firmar SIWE en nombre del EOA | Verifica que `address` matchee la player identity esperada — no confíes en delegated signers |
| Delegation a malicious contract | Si EOA delega a código comprometido, signatures podrían manipularse | No actionable a nivel SIWE — wallet-level concern |
| `getCode` returns delegation marker | `code !== "0x"` aunque sea EOA — detección naive falla | viem lo maneja; nunca uses tu propia detección heurística |

### Status en Ronin

Ronin **NO soporta EIP-7702 a 2026-05** (es feature de Ethereum mainnet via Pectra upgrade). Para CryptoDuels:

- No requiere acción inmediata
- Mantener `verifySiweMessage` (que ya maneja ERC-1271) garantiza forward-compatibility si Ronin lo adopta
- **viem 2.x (≥2.51):** EIP-7702 exports estabilizados — ya no se importan desde `viem/experimental` sino desde `viem` directamente. El `getDelegation` utility también está disponible. Sin impacto operacional para CryptoDuels mientras Ronin no adopte EIP-7702.

### Regla universal

Nunca asumas que SIWE signature es ECDSA-only. Siempre usa `verifySiweMessage` que auto-detecta EOA vs contract wallet vs delegated EOA.

---

## 4. ERC-7715 + ERC-7710 — Delegated Permissions

Standards en **DRAFT** (May 2024 → en desarrollo activo). Permiten que dapps soliciten permisos pre-aprobados a wallets, y que wallets deleguen capabilities a otras accounts.

### Roles

| ERC | Función |
|-----|---------|
| ERC-7715 | `wallet_grantPermissions` JSON-RPC method — la dapp pide permisos al wallet |
| ERC-7710 | Interface para redeem delegations — cómo el delegate ejerce los permisos |

### Use cases (lo que habilitan juntos)

- **Daily spending limits**: wallet principal delega allowance fija a wallet de uso diario
- **Onboarding sin firmas**: usuario completa acción (mint, claim) sin aprobar tx una a una
- **AI agent trading**: agentes con permisos limitados (símbolo, cantidad, tiempo)
- **Gas sponsorship**: terceros pagan gas por txs específicas

### Status (mid-2026)

- Ambos siguen en **DRAFT** EIP status
- MetaMask Delegation Toolkit es la implementación de referencia
- Snaps requeridos para acciones ERC-7715 corren **solo en Sepolia** testnet
- Sky Mavis / Ronin **no han anunciado soporte** a esta fecha

### Para CryptoDuels (Ronin)

| Caso | ¿Aplica MVP? | Notas |
|------|--------------|-------|
| Session keys para "sin firma por duelo" | NO — usamos custodia interna en Vault | Operator firma `createDuel` en nombre del jugador |
| AI bots jugando duelos | NO — fuera de scope MVP | Reconsiderar si añadimos tournaments con bots |
| Allowance USDC con expiración | NO | EIP-2612 permit ya cubre el caso, sin necesidad de 7715 |

**Regla actual:** No implementar 7715/7710. Re-evaluar en H2 2026 si Ronin Waypoint integra delegation toolkit.

---

## 5. Decisión: PASETO vs JWT (CryptoDuels)

Debate 2026: PASETO (Platform-Agnostic Security Tokens) sigue ganando adopción. Eliminó class de vulnerabilidades de JWT (algorithm confusion, downgrade `alg=none`, RS256→HS256 swap).

### Comparativa rápida

| Property | JWT | PASETO v4 |
|----------|-----|-----------|
| Algorithm choice | Múltiples (HS256, RS256, ES256, none) | Versioned (v4.public = Ed25519, v4.local = XChaCha20-Poly1305) |
| Algorithm confusion attacks | Posible si verificador acepta múltiples algs | Imposible by design |
| `alg=none` attack | Posible si lib mal configurada | Imposible — no existe el modo |
| Encryption native | NO (require JWE) | SÍ (v4.local) |
| Adopción / ecosystem | Universal | Creciente, menor que JWT |
| Library availability (Node) | `jose`, `jsonwebtoken` | `paseto`, `paseto-ts` |

### Decisión CryptoDuels

**Mantener JWT** (HS256 con `jose`) por:

1. **Compatibility**: Waypoint emite JWT (no PASETO) — necesitamos JWT verifier de todas formas
2. **Mitigations sufficient**: con `jose` (no `jsonwebtoken`) + algorithm pinning explícito (`algorithms: ["HS256"]`) + HttpOnly cookie + rotation, los attacks se cierran
3. **Refresh token opaque**: ya usamos opaque random 32-byte hex (no JWT) para refresh — no se beneficia de PASETO
4. **Switching cost > benefit**: zero adopción de PASETO en wallet ecosystem (todos firman/verifican JWT)

**Re-evaluar si:**

- Sky Mavis añade soporte PASETO a Waypoint (improbable a corto plazo)
- Surge CVE crítica en `jose` library
- Migramos a auth provider third-party (Auth0, Clerk) que ofrezca PASETO native

### Hard rules JWT (always-on)

- Algorithm pinning explícito: `jwtVerify(token, key, { algorithms: ["HS256"] })` — nunca confiar en el header
- Reject `alg: "none"` always (jose lo hace, jsonwebtoken NO por default)
- Refresh tokens: opaque random, NO self-contained JWT
- Access tokens: máximo 15 min lifetime, validados por signature
- HttpOnly cookie para refresh, memory para access

---

## 6. Reference

| Standard | Status | Relevant Spec |
|----------|--------|---------------|
| EIP-4361 (SIWE) | **Final** (Aug 2025) | https://eips.ethereum.org/EIPS/eip-4361 |
| ERC-1271 | **Final** | https://eips.ethereum.org/EIPS/eip-1271 |
| ERC-6492 | Adopted (Coinbase Smart Wallet, Safe) | https://eips.ethereum.org/EIPS/eip-6492 |
| EIP-7702 | **Activated** (Ethereum Pectra, May 2025) | https://eips.ethereum.org/EIPS/eip-7702 |
| ERC-7715 | DRAFT (active) | https://eips.ethereum.org/EIPS/eip-7715 |
| ERC-7710 | DRAFT (active) | https://eips.ethereum.org/EIPS/eip-7710 |
| PASETO v4 | RFC | https://github.com/paseto-standard/paseto-spec |
| ERC-8019 | DRAFT (Sep 2025) | https://eips.ethereum.org/EIPS/eip-8019 |

---

## 7. Constant-Time String Compare (anti timing oracle)

`safeCompare` se usa en `SiweVerifier` para comparar `message.nonce === expectedNonce` sin filtrar la longitud del nonce esperado por timing. El código vive en `apps/worker/src/auth/safe-compare.ts` (17 tests property-based con `fast-check` en `safe-compare.test.ts`, engram #1739/#1741).

### Por qué el patrón naïve falla

```ts
// ❌ ANTI-PATTERN — short-circuit en length-mismatch ES un timing oracle
function safeCompareBAD(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;  // ← leak (~10ns vs ~1μs)
  return timingSafeEqual(bufA, bufB);
}
```

El `return false` early ejecuta en ~10ns vs ~1μs de `timingSafeEqual`. Un atacante que controla el string enviado distingue "longitud incorrecta" de "longitud correcta, valor incorrecto" por latencia. Engram #1712 (MEDIUM tech-debt, cerrado en PR #460).

### Enfoques válidos

| Enfoque | Cómo | Tradeoffs |
|---------|------|-----------|
| **A — Hash-then-compare (SHA-256)** ⭐ | Hashear ambos a 32 bytes; `timingSafeEqual` sobre digests | Comparación constante independiente del input length. Patrón canónico Node.js 2026. |
| B — Pad-to-max-len | `Buffer.alloc(max(...))`, copy, AND con equality | Atacante dicta el max → DoS surface si no hay cap explícito. |
| C — `===` strict | Trivial | Short-circuit por byte → timing leak. NUNCA en path security-sensitive. |

### Recipe Approach A (production-ready)

```ts
import { createHash, timingSafeEqual } from 'node:crypto';

function digest(input: string): Buffer {
  return createHash('sha256').update(input, 'utf8').digest();
}

export function safeCompare(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}
```

**Por qué funciona**: SHA-256 produce siempre 32 bytes; `timingSafeEqual` sobre dos buffers de 32 bytes es tiempo constante. La colisión SHA-256 requiere 2^256 preimages.

### Cuándo aplicar

Aplica a: nonces SIWE, tokens de sesión, refresh tokens, hashes/fingerprints, API keys — cualquier "compare two strings of unknown length securely".

No aplica a: strings públicos (URLs, identifiers en logs) — overhead del hash sin beneficio.

### Tests obligatorios (fast-check)

| Test | Por qué |
|------|---------|
| `safeCompare(a, b) === (a === b)` ∀ a,b | Functional contract |
| `safeCompare('short', 'much longer')` no lanza | Length-mismatch handling |
| `safeCompare(a, b) === safeCompare(b, a)` | Symmetry |
| `safeCompare(s, s)` siempre true | Reflexivity |
