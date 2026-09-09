# Audit Firms Landscape 2026 — CryptoDuels Reference

> Actualizado mayo 2026. Para CryptoDuels MVP (TVL esperado < $1M initial, escala a $1M+).
> Fuentes: Sherlock 2026 pricing guide, Zealynx, Cyfrin, Datawallet, QuillAudits.

## Panorama 2026

- $3.4B perdidos en crypto en 2025 → industria profesionalizó bajo presión
- Audited apps = **10.8% de exploit losses** — tener audit NO garantiza seguridad
- La causa común en audits fallidos: **business logic nunca evaluada** (code correctness != protocol safety)
- Top-tier firms booking queues: **4–12 semanas** — reservar con antelación es crítico

## Firmas tier-1 — comparativa

### Cyfrin
- **Modelo**: Private Audits + CodeHawks (competitivo) + tooling (Aderyn, Solodit) + educación
- **Clientes**: ZKsync, Chainlink, Wormhole, Lido, Starknet, Ethena
- **Timeline**: Private audit 2–3 semanas; CodeHawks contest 1–3 semanas sin queue
- **Coste**: $25K–$80K+ según complejidad
- **Fit CryptoDuels**: excelente — DeFi P2P + UUPS + VRF están en su portfolio. Aderyn es de ellos
- **Booking**: queue típica 6–10 semanas

### Sherlock
- **Modelo**: Lifecycle security — AI analysis + senior-led audit + contest breadth + post-launch coverage pool
- **Fortaleza**: única firma combinando auditors humanos + insurance-like coverage pool post-launch
- **Timeline**: Contest 1–4 semanas (sin queue); private 3–5 semanas
- **Coste**: $40K–$100K prize pool para contests; private similar a Cyfrin
- **Fit CryptoDuels**: bueno — la coverage pool es bonus para TVL > $500K
- **Debilidad**: primarily EVM; coverage pool sustainability a escala no probada

### OpenZeppelin
- **Modelo**: Gold standard EVM — usan sus propias libs, mayor credibilidad para OZ-based contracts
- **Cobertura**: $50B+ TVL auditado, 700+ critical/high vulnerabilities encontradas, 30+ chains
- **Timeline**: 2–4 semanas estándar
- **Coste**: $50K–$200K+ (premium por marca)
- **Fit CryptoDuels**: muy bueno — el Vault usa OZ v5 (UUPS, SafeERC20, Pausable). Credibilidad máxima
- **Nota**: más caro, vale la pena si el presupuesto lo permite y TVL es > $1M

### Trail of Bits
- **Modelo**: Deep technical research — symbolic execution, custom tooling (Slither es de ellos)
- **Fortaleza**: los más profundos en análisis de bajo nivel, EVM semantics, cryptography
- **Timeline**: 3–6 semanas (queue 8–12 semanas)
- **Coste**: $80K–$300K+ (top-end del mercado)
- **Fit CryptoDuels**: overkill para MVP, ideal para V2+ cuando TVL escala

### Code4rena
- **Modelo**: Competitive audits con comunidad de "Wardens" (open, no curated)
- **Timeline**: Fixed window 1–4 semanas, sin queue — el más rápido para llegar a mainnet
- **Coste**: $30K–$100K prize pool (variable según hallazgos)
- **Fit CryptoDuels**: bueno para segunda revisión o complemento — muchos ojos = hallazgos distribuidos
- **Nota**: adquirido por Zellic en 2024, opera independientemente

### Spearbit
- **Modelo**: Curated network of top independent auditors
- **Timeline**: 2–4 semanas
- **Coste**: $40K–$150K
- **Fit CryptoDuels**: alternativa a Cyfrin para presupuesto similar con auditors top-ranked

## Estrategia recomendada por budget

### Budget < $40K (CryptoDuels MVP, TVL < $500K)
- **Opción A**: Cyfrin private audit ($25–35K, 2–3 semanas)
- **Opción B**: Code4rena contest ($30K prize pool, 2 semanas, sin queue)
- Complementar con: CertiK AI Auditor (gratuito en public testing 2026) + bug bounty Immunefi desde día 1

### Budget $40K–$90K (TVL $500K–$1M)
- **Recomendado**: Cyfrin private ($35–45K) + Code4rena contest ($30K) — hybrid approach
- O: Sherlock private/contest ($50–80K) — lifecycle coverage incluida

### Budget > $90K (TVL > $1M, pre-escala)
- **Dual audit**: Cyfrin + Sherlock (o OpenZeppelin + CodeHawks) — $65–120K total
- Máxima cobertura antes de escalar TVL
- MiCA EU: si operas USDC en jurisdicción EU, audit externo puede ser requisito legal

## Hybrid approach — mejor cobertura por coste

La estrategia probada (2026):
1. **Tier-2 firm** ($10–20K) → cleanup de issues conocidos
2. **Competitive audit** (Sherlock/Code4rena, $30–50K prize pool) → "hundreds of eyes"

Resultado: mejor cobertura que una sola firma de $150K por ~$80K total.

## Cuándo contratar AI auditors (pre-firma humana)

| Herramienta | Estado 2026 | Uso recomendado |
|---|---|---|
| CertiK AI Auditor | Public testing, 88.6% accuracy en 35 hacks 2026 | Pre-screening gratuito antes del audit humano |
| AuditBase | Beta | Complemento a static analysis |
| Nethermind AuditAgent | Beta | Alternativa experimental |
| Coinbase Frosty | Interno, no público | No disponible para CryptoDuels |

**Regla**: AI auditors como **primer filtro**, nunca como reemplazo. El 10–30% de business logic + novel attack chains sigue requiriendo revisión humana experta.

## Red flags al evaluar una firma

- No tiene portfolio público de audits de contratos UUPS/upgradeable
- No ejecuta invariant testing como parte del proceso
- No hace kickoff call para entender la arquitectura
- Timeline < 1 semana para contratos no triviales
- No provee retesting de fixes incluido en el precio

## Presupuesto CryptoDuels — decisión

| Etapa | TVL esperado | Estrategia | Presupuesto |
|---|---|---|---|
| MVP testnet → mainnet | < $500K | Cyfrin private + bug bounty Immunefi | $25–40K |
| Post-traction | $500K–$1M | Cyfrin + Code4rena hybrid | $50–80K |
| Escala | > $1M | Dual audit (Cyfrin + Sherlock / OZ) | $65–120K |

> Sin presupuesto de audit: prolongar testnet + activar bug bounty Immunefi desde día 1 + autoaudit riguroso.
> TVL > $1M sin audit externo = negligencia.
