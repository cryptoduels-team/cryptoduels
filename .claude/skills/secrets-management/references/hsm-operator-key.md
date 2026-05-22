# HSM / KMS para OPERATOR_PRIVATE_KEY — Pre-mainnet

> Relevante cuando el equipo decida escalar más allá de Railway sealed o preparar mainnet.
> Decisión actual: **abierta** (ver tabla de tradeoffs). Railway sealed cubre alpha/testnet.

## Contexto

La `OPERATOR_PRIVATE_KEY` firma TODAS las transacciones on-chain del protocolo. En Railway
sealed, la clave reside cifrada en el disco de Railway — no exportable desde el dashboard,
pero vive como material de clave en el filesystem del runner. Para mainnet con fondos reales,
la arquitectura de KMS/HSM elimina ese riesgo: **la clave nunca sale del módulo**.

## Opciones comparadas

| Opción | FIPS | SECP256K1 | BYOK | Costo/mes | Constraint |
|---|---|---|---|---|---|
| **Railway sealed** | ❌ | N/A | N/A | $0 extra | Clave en disco del runner |
| **AWS KMS + CloudHSM** | FIPS 140-3 L3 | ✅ | ✅ (import asimétrico) | ~$1/key + $0.03/10k ops | Sign-only, no export |
| **GCP Cloud HSM** | FIPS 140-2 L3 | ✅ | ✅ | $2.50/key/mes + $0.15/10k ops | Sign-only, no export |
| **HashiCorp Vault Transit** | Opcional (Enterprise) | ✅ | ✅ | Self-hosted o HCP | Operacional más complejo |
| **Hardware wallet (Ledger/Trezor)** | Físico | ✅ | ✅ | $100–300 HW una vez | Manual, no automatizable |

> Para firma automatizada en worker (sign-as-a-service): AWS KMS o GCP Cloud HSM son los
> únicos paths que dan firma non-interactive + auditable + clave no-exportable.

## Flujo de firma con KMS (AWS/GCP)

El worker **no carga la clave privada en memoria**. En su lugar:

```
1. Worker construye tx con ethers.js / viem
2. Llama KMS.sign(keyId, txHash)   ← SECP256K1 ECDSA
3. KMS retorna firma ASN.1 DER
4. Worker extrae R, S, V (DER → Ethereum format)
5. Broadcast tx firmada
```

La clave nunca viaja por la red. Sólo el hash de la transacción entra al KMS.

### Librería de referencia

**`web3-kms-signer`** (`github.com/JonathanOkz/web3-kms-signer`) — soporta AWS KMS y GCP KMS
con ethers.js. Maneja la conversión DER→Ethereum automáticamente.

```ts
import { KMSSigner, Providers } from 'web3-kms-signer'

const signer = new KMSSigner({
  provider: Providers.AWS,
  keyId: process.env.KMS_KEY_ID,  // ARN del key en KMS
  region: 'us-east-1',
})
const txHash = await signer.sendTransaction(tx)
```

## Consideraciones BYOK (Bring Your Own Key)

Si la clave del operador ya existe (generada fuera de KMS), ambos proveedores permiten
importar el material asimétrico. Importante:

- AWS: crear CMK con key spec `ECC_SECG_P256K1`, import wrapping key `RSA_AES_KEY_WRAP_SHA_256`
- GCP: protección `HSM` al crear la key version (no `SOFTWARE`)
- Tras el import, la clave original debe destruirse o custodiarse offline

## Decisión para CryptoDuels

| Fase | Recomendación |
|---|---|
| Alpha / Saigon testnet | Railway sealed — suficiente, $0 extra |
| Beta / fondos reales pequeños | Evaluar GCP Cloud HSM ($2.50/mes) — sign-only, auditable |
| Mainnet / fondos significativos | KMS obligatorio + auditoría de acceso + alertas de uso anómalo |

> Ver `operator-wallet-management` skill para el patrón completo del worker (nonce queue,
> mutex, log estructurado por tx).

## Fuentes

- [AWS: Import Ethereum private keys to KMS](https://aws.amazon.com/blogs/web3/import-ethereum-private-keys-to-aws-kms/)
- [AWS KMS Signer library](https://dev.to/aws-builders/introducing-the-aws-kms-signer-library-secure-blockchain-transactions-with-ease-1n5f)
- [GCP KMS + Ethereum](https://github.com/TMCTG/GCP-KMS-ETH-Private-Key-Import-Sign-Tx)
- [web3-kms-signer](https://github.com/JonathanOkz/web3-kms-signer)
