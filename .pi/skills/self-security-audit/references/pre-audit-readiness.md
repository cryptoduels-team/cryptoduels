# Pre-External-Audit Readiness — CryptoDuels

> Preparación ANTES de contratar una firma externa. Cada punto reduce coste y tiempo de audit.
> Fuente de referencia: OpenZeppelin Readiness Guide, Hacken, scsfg.io, Zealynx 2026.

## Por qué importa

Proper preparation can save **$20,000–$50,000** on a major audit (Sherlock 2026 pricing reference).
Implementing fuzz testing + invariant tests puede bajar el presupuesto un **15–25%**.
Evitar el urgency premium (30–50% extra) reservando con **2–3 meses de antelación**.

## Checklist de audit-readiness (binario — todo o nada)

### 1. Code Freeze en commit hash específico

- [ ] Definir el commit hash exacto para el audit ANTES de contratar
- [ ] Congelar toda lógica nueva (no merges a la rama de release durante el audit)
- [ ] Documentar el hash en el contrato con la firma: `git log --oneline -1`
- [ ] Solo aceptar hotfixes críticos durante el audit (con notificación al auditor)

> Cualquier cambio post-inicio invalida los hallazgos preliminares.

### 2. Test coverage — 100% Branch para audit submission

- [ ] Alcanzar **100% Branch Coverage** en Vault y GameResolver antes de enviar
  - Internal target CryptoDuels: ≥90% branches (suficiente para CI)
  - External auditor baseline 2026: **100% branch** (requerido por top-tier firms)
  - Delta: el gap entre 90% y 100% se resuelve ANTES de contratar, no después
- [ ] Coverage report generado y adjunto: `forge coverage --report lcov`
- [ ] Sin dead code — Slither `dead-code` detector limpio

### 3. Invariants formalizados (lista escrita)

Auditors usan esta lista para configurar herramientas de formal verification (Halmos, Certora).

- [ ] Las 4 invariantes del Vault documentadas como comentarios NatSpec + tests
- [ ] Cada invariante tiene: descripción en prose, formulación matemática, test Foundry passing
- [ ] Medusa 50K runs sin contraejemplo en las 4 invariantes
- [ ] Ver `references/invariant-tests.md` para formulación completa

### 4. Documentación NatSpec completa

- [ ] Cada función `public`/`external` con `@notice`, `@param`, `@return`
- [ ] Cada evento con descripción de cuándo se emite
- [ ] Roles y privilegios documentados: Owner, Operator, VRF Coordinator
- [ ] Glosario de términos del dominio: duel, escrow, tier, operator, inDuel
- [ ] `docs/product/ARCHITECTURE.md` actualizado con diagrama de flujo de fondos

### 5. Scope document para el auditor

Entregar junto con el repositorio:

```markdown
## Audit Scope — CryptoDuels vX.Y.Z

**Commit hash:** <hash>
**Branch:** <release/vX.Y.Z>
**In-scope files:**
  - contracts/src/CryptoDuelsVault.sol
  - contracts/src/GameResolver.sol
  - contracts/src/VRFConsumer.sol
**Out-of-scope:** apps/worker, apps/web, third-party libs
**Known risks accepted:** [listar explícitamente]
**Areas de mayor preocupación:** [guiar al auditor]
**External dependencies:** USDC (Circle), VRF (Ronin), UUPS (OZ v5)
**Chain:** Ronin Mainnet (chainId: 2020)
```

### 6. Reproducible setup — "one-command clone"

- [ ] `README.md` con setup completo: `pnpm install && forge build && forge test`
- [ ] Sin dependencias privadas no documentadas
- [ ] RPC endpoints documentados (Saigon testnet + mainnet)
- [ ] Variables de entorno: `.env.example` con todas las keys necesarias (sin valores reales)
- [ ] `forge remappings.txt` o `foundry.toml` limpio y funcional
- [ ] OpenZeppelin Contracts compatible: verificar que no se usan APIs breaking (OZ 5.6 → 5.7 rc EIP712 no impacta, pero RateLimiter + SimulateCall APIs nuevas pueden requerir ajustes)

### 7. Pre-audit tool sweep (obligatorio antes de contratar)

Reduce el tiempo facturable del auditor en issues obvios:

- [ ] Slither: 0 HIGH/CRITICAL sin justificación documentada
- [ ] Aderyn: 0 HIGH sin justificación documentada
- [ ] Mythril: ejecutado en Vault y GameResolver, findings triageados
- [ ] Solhint: 0 errores de security rules
- [ ] `pnpm audit`: 0 vulnerabilidades CRITICAL/HIGH en deps
- [ ] TruffleHog: 0 secrets verificados en git history

### 8. Comunicación pre-audit con el auditor

- [ ] Kickoff call agendado: explicar arquitectura, demostrar flujo de fondos
- [ ] Señalar áreas de mayor preocupación explícitamente
- [ ] Proveer test harness para que el auditor pueda correr los tests
- [ ] Definir canal de comunicación durante el audit (Telegram/Slack dedicado)

## Timeline recomendado (backward planning desde mainnet)

| Hito | Tiempo antes de mainnet |
|---|---|
| Reservar audit firm | T−14 semanas (booking queues: 4–12 semanas) |
| Code freeze + commit hash | T−10 semanas |
| 100% branch coverage alcanzado | T−10 semanas |
| Pre-audit tool sweep limpio | T−9 semanas |
| Scope document entregado | T−9 semanas |
| Audit comienza | T−8 semanas |
| Audit finaliza (2–3 semanas) | T−5 semanas |
| Fix + retest por el auditor | T−3 semanas |
| Code freeze final | T−2 semanas |
| Mainnet deploy | T−0 |

> Booking queues de 4–12 semanas son la norma en 2026 para top-tier firms.
> Sin reserva anticipada, el urgency premium es 30–50% extra.

## Reducción de coste práctica

| Acción | Ahorro estimado |
|---|---|
| Fuzz tests + invariant tests completos | −15 a −25% del presupuesto |
| NatSpec + documentación completa | −10% del presupuesto |
| Pre-audit tool sweep limpio | −1–2 días de tiempo facturable |
| Reservar con 2–3 meses de antelación | Evitar urgency premium 30–50% |
| Hybrid approach (tier-2 + contest) | Mejor cobertura por mismo coste |
