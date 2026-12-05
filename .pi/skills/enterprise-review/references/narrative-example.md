# Ejemplo de narrativa final del review

Referencia para `enterprise-review/SKILL.md` sección "Narrativa final (OUTPUT FIJO)". Muestra cómo debe verse la narrativa que el director recibe después del dashboard y antes de la Fase Final: Ship. Empieza SIEMPRE por la versión corta POR RONDA y puede extenderse con las secciones de detalle.

## Ejemplo (basado en PR #730 — 14 NOT_IMPL design items)

```
[OUTPUT] Narrativa final del review

### Contexto: qué pasaba

Se revisó el diff de la rama fix/design-notimpl-batch-3 que implementaba 14
items de diseño no implementados (NOT_IMPL) detectados por verify-skills. La
complejidad se clasificó como SUBSTANTIAL (9 archivos creados, 8
modificados, 31 tests nuevos). No tocaba paths críticos (ni contratos, ni
auth, ni wallet, ni worker), por lo que no se requirió judgment-day (el
review adversarial con dos jueces ciegos). El riesgo principal era de
calidad de diseño y accesibilidad, no de seguridad de fondos.

### Cómo se abordó

Se ejecutaron 3 rondas adaptativas. R0 (pre-flight) corrío Semgrep Pro
(escáner de seguridad) sobre todo el diff — 0 findings. pnpm audit (auditoría
de dependencias) — 0 vulnerabilidades HIGH/CRITICAL. Se capturó el SHA base
para análisis incremental. R1 (discovery) lanzó los 4 agentes de review en
paralelo via el mecanismo de sub-agentes del runtime: review-risk (seguridad), review-readability (claridad
del código), review-reliability (tests y comportamiento), review-resilience
(tolerancia a fallos). Cada agente recibió el diff incremental y las skills
matching por path — contexto fresco, sin findings previos para evitar
sesgo de anclaje. Los 4 agentes devolvieron 3 CRITICAL y 4 WARNING. Se
aplicaron los fixes AUTO-FIX-SAFE sin checkpoint, los AUTO-FIX-REVIEW con
re-ejecución de tests, y se auto-resolvieron los ASK-MEDIUM. R2 (hardening)
se saltó porque R1 dejó 0 findings MEDIUM. R3 (polish) aplicó el senior gate
formal con las 9 preguntas: "¿un ingeniero de Apple, Microsoft o Google
validaría esto hoy, estándar 2026?". Las 9 pasaron.

### Qué se arregló

En R1, el agente review-reliability encontró que los valores de duración de
animación en CSS (200ms, 300ms, 500ms, 800ms) no coincidían con los del
código TypeScript (150ms, 250ms, 400ms, 600ms). Antes, esto significaba que
las animaciones se veían distintas según si venían de CSS o de Framer Motion
— el usuario percibía inconsistencia visual. Ahora, ambos usan los mismos
valores y la experiencia es consistente.

El agente review-readability encontró que los tokens oklch (un modelo de
color moderno) usaban el prefijo --color-* que colisionaba con @theme inline
de Tailwind v4. Antes, esto podía causar que Tailwind sobrescribiera los
tokens oklch con los del theme, perdiendo los valores. Ahora, los tokens
oklch usan --color-oklch-* y no hay colisión.

El agente review-resilience encontró que el banner de cookies accedía a
localStorage sin try/catch. Antes, en Safari modo privado, esto lanzaba
QuotaExceededError y la página se rompía. Ahora, hay try/catch con logging
estructurado y el banner falla silenciosamente sin romper la página.

### Cómo se verificó

- Tests: 246/246 pasando tras todos los fixes de R1, 0 regresiones
- Semgrep: 0 findings ERROR, 0 WARNING
- pnpm audit: 0 vulnerabilidades HIGH/CRITICAL
- Senior gate: 9/9 preguntas aprobadas
- Quality gates: coverage delta ≥ 0, complejidad ≤ 20, type coverage 99%+
- Motor: 4R agents (SUBSTANTIAL, sin paths críticos)
- Adversarial: N/A (no toca contracts/, auth/, wallet/, operator/)

### Fuentes consultadas

- Docs oficiales: Next.js 16 App Router metadata API (validación de JSON-LD con
  nonce), Tailwind v4 @theme inline (validación de colisión de tokens)
- Skills: blockchain-game-security (CSP nonce rules), accessibility (ARIA
  validation), high-end-visual-design (oklch token patterns)
```

## Principios

- **Narrativa, no bullets**: el director debe poder leer de principio a fin y entender la historia completa.
- **Lenguaje simple**: cualquier término de dominio (Semgrep, oklch, ARIA, nonce, etc.) se define entre paréntesis la primera vez.
- **Ejemplos antes vs. ahora**: cada finding se explica con un escenario concreto de CryptoDuels — qué pasaba antes y cómo queda después.
- **Evidencia verificable**: la sección "Cómo se verificó" contiene datos que el director puede comprobar (tests N/N, Semgrep 0, etc.).
- **Fuentes concretas**: docs oficiales, web, y skills con qué aportó cada una.

## Versión corta POR RONDA (el formato fijo obligatorio)

Antes de las secciones de detalle, la narrativa abre con el conteo ronda a ronda. Ejemplo
(mismo caso ficticio de un fix de UI + seguridad):

> R0: El escáner de seguridad (Semgrep) y el auditor de dependencias (pnpm audit) salieron
> limpios: 0 problemas. El PR clasificó como SUBSTANTIAL tocaba worker aunque no contratos.
>
> R1: Los agentes encontraron que un botón que debía estar centrado se salía de la pantalla
> porque el contenedor tenía un ancho fijo que no contemplaba móviles. Lo arreglé haciendo el
> ancho relativo (`apps/web/src/components/Foo.tsx`) y el test `foo.test.tsx` lo pinnea.
>
> R2: Había un bug en el selector de wallets que permitía a un atacante… Lo arreglé mirando
> las skills de seguridad que tenemos (blockchain-game-security, siwe-authentication) y la
> documentación oficial de WalletConnect ([URL]). El hook de pre-commit ahora lo atrapa.
>
> R3: Los jueces ciegos respondieron las 9 preguntas del senior gate: 8 PASS y 1 con
> hallazgo (comentario de código que decía lo contrario de lo que hace el código) —
> corregido en ronda.
>
> R4-K: Quedó registrado en el ledger permanente: cada fix tiene gate visto fallar
> (test/hook). El curador actualizó 2 skills para que el próximo review no vuelva a pisar
> el mismo hueso.

Solo después viene el detalle ampliado (las 5 secciones de contexto/abordado/arreglado/
verificación/fuentes) si hubo contenido que la versión corta no alcanza a explicar.
