# Runbook: servicio Railway del keeper (orphan-duel)

> **Clase: R (recetario)** · 2026-12-05 · Origen: R17 (roadmap REA) + ADR-0042

Severidad: SEV2 (duelos colgando sin refuerzo). Audiencia: guardia + deploy.
El keeper corre como **segundo servicio Railway**, no dentro del worker.

## Por qué dos servicios

La promesa del keeper es cubrir duelo que el worker no vio **mientras estaba
caído**. Si el keeper corre dentro del worker, una caída del worker se lleva
al vigilante — la clase de fallo sincronizado que el keeper existe para
evitar. Con servicios separados:

- Worker caído → WS fuera + matchmaker parado, PERO el keeper sigue barriendo
  la cadena y expirando duelos con refund (ver `docs/runbooks/duel-expiration.md`).
- Keeper caído → el DuelReaper del worker sigue siendo la primera vía; el
  keeper es el segundo par de ojos.

## Qué cambió (repo)

- `.railway/railway.ts`: segundo recurso `keeper` — mismo repo y misma rama,
  Dockerfile `apps/worker/Dockerfile.keeper`, start
  `node --import ./apps/worker/dist/otel-bootstrap.js apps/worker/dist/keeper-main.js`,
  `restartPolicyType: ALWAYS`, `drainingSeconds: 30`,
  **sin healthcheck** (no escucha puerto; un healthcheck sería un redeploy
  infinito). Variables: subconjunto del worker + `KEEPER_PRIVATE_KEY`
  (propia, `preserve()`).
- `scripts/check-railway-iac.test.mjs`: 7 invariantes (servicio declarado,
  Dockerfile correcto, sin healthcheck, preload OTLP, clave en `preserve()`,
  sin permisos del operator, flag `ORPHAN_KEEPER_ENABLED` intacto para
  rollback). Corren con `pnpm test:hooks`.
- Gate `check-railway-iac` (pre-commit) sigue pasado: el servicio nuevo
  reutiliza los invariantes existentes (preload, draining ≥ 20, ALWAYS).

## Despliegue (director)

```bash
railway upgrade                      # CLI ≥ 5.77.1 antes de tocar config
railway config plan                  # revisar el diff: servicio keeper nuevo
railway config apply                 # crear el servicio (variables preserve()
                                     # se rellenan en el dashboard en el paso siguiente)
```

1. En el dashboard, en el servicio **keeper** nuevo, rellenar:
   - `KEEPER_PRIVATE_KEY` — clave NUEVA fondeada con ~5-10 RON de flotante
     (el bounty de 0,10 USDC cubre el gas de cada `expireDuel`; la clave NO
     es la del operator, y SIWE no la toca).
   - `VAULT_ADDRESS`, `CHAIN_ID`, `RONIN_RPC_URL` — mismos valores que el
     worker (copiar del servicio worker).
   - `OTEL_EXPORTER_OTLP_LOGS_HEADERS`, `OTEL_RESOURCE_ATTRIBUTES` — copiar
     del worker (renombrar el dataset no es necesario: el atributo
     `service.name` viene de `RAILWAY_SERVICE_NAME` y distingue keeper).
2. El despliegue corrobora: `railway logs keeper` muestra
   `keeper:starting` con address ≠ operator y `keeper:gas` con el flotante.
3. Desactivar la copia in-worker para cerrar la redundancia: en el servicio
   worker, `ORPHAN_KEEPER_ENABLED=false` (preserve o literal en el dashboard).
   El flag queda en el schema — volver a `true` es el rollback barato.

⚠️ **Regla de no topar el nonce**: los servicios worker y keeper usan claves
DISTINTAS — el keeper nunca toca el nonce del operator. Verificar en el boot
log que `keeper:starting.address` ≠ `worker:ready.operator`.

## Chequeo post-deploy (30 s)

- `railway logs keeper` → `keeper:ready` con interval y window.
- En Saigon, algún `expireDuel` del keeper con address del keeper cuando
  toque; los logs del keeper lo mostrarán como `keeper:expired` con tx.
- Axiom: query `service.name="keeper"` → presencia de `keeper:starting`,
  `keeper:gas`, `keeper:ready`.

## Fallo

| Síntoma | Causa probable | Acción |
|---|---|---|
| keeper en restart-loop | falta `KEEPER_PRIVATE_KEY` o formato 0x64hex | dashboard → completar variable; el boot log dice cuál |
| `keeper:no_gas` en logs | flotante agotado | fondear la clave del keeper (la dirección está en `keeper:starting`) |
| logs sin `keeper:ready` | el preload OTLP falta | comprobar `start` en IaC (gate de 7 invariantes); re-deployar |
| worker + keeper ambos abajo | Railway caído / plan | ver Williams tower, sev3; el DuelReaper vuelve cuando suba |

## Rollback

Servicio `keeper` en Railway → pausar (dashboard) o
`ORPHAN_KEEPER_ENABLED=true` de vuelta en el worker y re-deployar. El
comportamiento previo (keeper in-worker) se restaura íntegro sin código.
