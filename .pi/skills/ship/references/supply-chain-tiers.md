# Supply Chain Cooldown Tiers

Tiered cooldown periods para bumps de dependencias. El threshold uniforme de 48h trata a `viem` igual que a `prettier` — y eso es incorrecto. Paquetes con blast radius alto necesitan cooldowns más largos.

## Por qué tiers

Un compromise en `viem` afecta a TODO el código que mueve fondos. Un compromise en `prettier` afecta a la formatación. La ventana de exposición debe ser proporcional al daño potencial.

Datos históricos (2026):
- Axios marzo 2026: 5 minutos entre publish malicioso y primer Dependabot PR.
- Trivy marzo 2026: force-push a 75 tags de una acción.
- LiteLLM, Checkmarx abril 2026: cadenas similares.
- **Mini Shai-Hulud Wave 4 (CVE-2026-45321, mayo 2026)**: paquetes npm con provenance comprometida publicados con signing key válido. `npm audit signatures` devuelve OK aunque el paquete sea malicioso — la firma es legítima, el contenido no. Lección: signatures no equivale a trust. Ver `secrets-management` Q2.

48h cubre la mayoría de casos donde la comunidad detecta el compromise. Pero para paquetes críticos, queremos margen extra.

### GitHub Actions deshabilitadas — cooldown 14 días

Tras Wave 4, cualquier GitHub Action que haya sido deshabilitada y luego re-habilitada debe pasar un cooldown de 14 días antes de que el ship la acepte como "confiable". El vector: un repositorio de una Action puede ser comprometido mientras el workflow está pausado (sin CI que lo detecte). Cooldown aplica también si el owner del repo cambió de mano.

```bash
# Verificar si un workflow tiene historial de disable/enable reciente
gh run list --workflow {workflow.yml} --limit 20 --json createdAt,status
```

Si hay un gap > 3 días sin runs seguido de re-activación → forzar cooldown 14d o ESCALAR (R9 aplica).

## Tiers

### Tier 0 — Crítico (cooldown 7 días)

Paquetes que tocan dinero, claves o consenso on-chain. Un compromise = pérdida directa de USDC.

- `viem`, `wagmi`, `@wagmi/core`, `@wagmi/connectors`
- `@ronin-network/*`, `@sky-mavis/*`, `@axie-infinity/*`
- `siwe`, `@siwe/*`
- `ws` (websocket transport del worker)
- `ethers` (legacy, si aún aparece en lockfile)
- `@openzeppelin/contracts`, `@openzeppelin/contracts-upgradeable`
- Cualquier paquete cuyo nombre matchee `*-crypto*`, `*-wallet*`, `*-signer*`, `*-vault*`

### Tier 1 — Sensible (cooldown 72h = 3 días)

Paquetes con alto blast radius pero sin acceso directo a fondos.

- `next`, `react`, `react-dom`
- `vitest`, `@vitest/*` (mocks pueden afectar tests críticos)
- `hardhat`, `@nomicfoundation/*`
- `axios`, `node-fetch`, `undici` (HTTP client = vector clásico)
- `redis`, `ioredis`, `@redis/*`
- `zod` (validation boundary)
- `@types/node` (puede inyectar tipos que ocultan vulnerabilidades)

### Tier 2 — Estándar (cooldown 48h)

Default para el resto de runtime dependencies. Balance entre seguridad y velocidad.

- Cualquier paquete bajo `dependencies` que no sea Tier 0 o 1.

### Tier 3 — Tooling (cooldown 24h)

DevDependencies que NO afectan runtime ni build artifacts.

- `prettier`, `eslint`, `@eslint/*`
- `typescript` (paradoja: es Tier 3 porque output no es ejecutado a runtime, pero un TS comprometido podría inyectar tipos. Mantener 24h pero monitorear)
- `@types/*` (excepto `@types/node`)
- Tooling de CLI puro (`tsx`, `tsup`, `vite-node`, etc.)

### Tier 4 — Sin cooldown

Paquetes locales del workspace, paquetes pinned a SHA exacto, paquetes oficiales `@cryptoduels/*`.

## Dependabot default cooldown alignment (2026-07-14)

GitHub introduced a **default 3-day (72h) package cooldown** for Dependabot version updates. This means Dependabot no abrirá PRs de versión hasta que el paquete lleve al menos 3 días en el registro ([source](https://github.blog/changelog/2026-07-14-dependabot-version-updates-introduce-default-package-cooldown)).

Implicaciones para el ship:

- **Dependabot version updates**: ya tienen 72h de protección automática — el cooldown del ship sigue aplica como capa adicional, pero el window de riesgo se reduce significativamente.
- **Dependabot security updates**: NO se ven afectadas por este cooldown — siguen abriendo inmediatamente. El ship no aplica cooldown a security updates (R3 solo para version bumps).
- **Bumps propios (no Dependabot)**: el cooldown del ship aplica siempre — el ship crea PRs directos, no hay cooldown automático.
- **`.github/dependabot.yml`**: se puede configurar cooldown con la opción `cooldown` para ajustar el window ([docs](https://docs.github.com/code-security/dependabot/working-with-dependabot/dependabot-options-reference#cooldown)). Para CryptoDuels, el default de 72h es compatible con nuestros Tier 1/2 cooldowns.

Nota: este cooldown es **inicial** y puede ser extendido por el equipo. No lo asumas como permanente — monitorizar changelogs de GitHub.

## Cómo verificar

```bash
# Fecha de publish del bump
PKG="viem"
VERSION="2.21.0"
PUBLISH_TIME=$(npm view "${PKG}@${VERSION}" time.modified --json 2>/dev/null | tr -d '"')

# Si npm view falla por red, fallback al PR createdAt
if [ -z "$PUBLISH_TIME" ]; then
  PUBLISH_TIME=$(gh pr view {N} --json createdAt --jq .createdAt)
  echo "WARN: npm view failed, falling back to PR createdAt — less accurate"
fi

# Calcular horas desde publish
HOURS_SINCE=$(( ( $(date +%s) - $(date -d "$PUBLISH_TIME" +%s) ) / 3600 ))
echo "Hours since publish: $HOURS_SINCE"
```

Comparar `HOURS_SINCE` contra el cooldown del tier:

| Tier | Cooldown horas | Decisión |
|------|---------------:|----------|
| 0 | 168 | `< 168h` → ESPERAR |
| 1 | 72 | `< 72h` → ESPERAR |
| 2 | 48 | `< 48h` → ESPERAR |
| 3 | 24 | `< 24h` → ESPERAR |
| 4 | 0 | siempre OK |

## Fallback cuando npm view falla

Si la red está caída o npm rate-limita:

1. **Fallback 1**: usar `gh pr view {N} --json createdAt`. Es una proxy menos precisa (el PR puede crearse horas después del publish), pero es **conservadora** — si pasaron las horas del cooldown desde la creación del PR, casi seguro pasaron desde el publish.

2. **Fallback 2**: si ambos fallan, **ESPERAR por defecto** y reportar al usuario que la verificación falló. Nunca asumir "fresh = OK" cuando no se puede verificar.

3. **NUNCA**: saltar el cooldown porque "la red falla". El silent-pass es exactamente el vector que estos cooldowns existen para mitigar.

## Override explícito

Para casos legítimos donde un bump CRÍTICO necesita merge antes del cooldown (ej: parche de seguridad upstream para CVE activo):

```
--override-cooldown=PKG@VERSION:reason
```

Ejemplo:
```
/ship --override-cooldown=axios@1.7.10:CVE-2026-XXXX-fix-active-exploitation
```

Override:
- Requiere razón explícita en el flag.
- Se documenta en el PR body bajo "Excepción de cooldown".
- Se registra en Engram con `topic_key: ship/{branch}/cooldown-override`.
- NO aplica a Tier 0 — para Tier 0, el override siempre escala al usuario.

## Audit trail

```
engram save(
  title: "Cooldown evaluation — PR #{N} — {pkg}@{version}",
  topic_key: "ship/{branch}/{HEAD-SHA-7}/cooldown/PR-{N}",
  type: "decision",
  content: |
    Package: {pkg}
    Version: {version}
    Tier: {0-4}
    Hours since publish: {N}
    Cooldown threshold: {N}h
    Decision: {WAIT | OK | OVERRIDE}
    Source: {npm view | gh pr createdAt | unavailable}
    Override reason: {N/A | provided reason}
)
```

## Anti-patrones

| Anti-patrón | Por qué está mal |
|-------------|------------------|
| Threshold uniforme 48h para todos los paquetes | Subestima Tier 0/1 y sobrestima Tier 3 |
| Saltar cooldown para Tier 0 con `--override-cooldown` sin escalación | Tier 0 mueve dinero — siempre humano |
| Asumir "Dependabot lo verificó" — no, los compromise actuales explotan exactamente esa confianza | Axios marzo 2026 fue automático |
| `time.modified` en lugar de `time.{version}` específico de la versión | `time.modified` puede reflejar metadata edits, no el publish real. Usar `time["{version}"]` cuando esté disponible |
| Cooldown sólo en bots, ignorando humanos | Un humano puede haber instalado upstream comprometido sin saberlo |
