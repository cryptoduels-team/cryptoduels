# El orphan-duel keeper corre como servicio Railway dedicado, no dentro del worker

El vigilante que expira duelos y recoge refunds en la cadena corre como **segundo
servicio Railway** (`keeper`), con su propia clave y ciclo de despliegue; la copia
in-worker se desactiva por variable (`ORPHAN_KEEPER_ENABLED=false`) y queda como
rollback de una línea.

## Contexto

- El keeper ya existe como proceso standalone (`apps/worker/src/keeper-main.ts`,
  clave propia `KEEPER_PRIVATE_KEY`, Dockerfile `apps/worker/Dockerfile.keeper`),
  pero su despliegue nunca se declaró: la única instancia viva era la copia
  in-worker (`bootstrap-background.ts:128`), que comparte proceso, reinicio y
  destino con el worker.
- La revisión R17 del programa REA(`rea-research`, keeper-durable-operation)
  midió el fallo de clase: si el worker se cae, el único barrendero de cadena se
  cae con él — exactamente la ventana que el keeper existe para cubrir (un duelo
  creado mientras el worker estaba abajo se queda ACTIVE sin refund hasta que
  alguien lo vea a mano). Evidencia operativa: el refund es permissionless
  (`expireDuel` + bounty 0,10 USDC en `CryptoDuelsVaultSkill.sol:124`), así que
  el vigilante no necesita permisos de fondos.
- Las alternativas gestionadas (Chainlink Automation, Gelato) quedaron
  descartadas por R17 con fuente oficial: Chainlink no soporta Ronin/Saigon y
  deprecó v1 (2026-06-30) y v2.1 (2026-07-31); Gelato cubre Saigon testnet pero
  no Ronin mainnet (49 redes oficiales). Mover la ruta del dinero a un SaaS
  externo contradice el principio de borrado arquitectónico (PER) del repo.

## Decisión

1. **El keeper se despliega como segundo servicio Railway**, declarado en la IaC
   (`.railway/railway.ts`, recurso `keeper`): mismo repo, Dockerfile
   `apps/worker/Dockerfile.keeper`, start con preload OTLP
   (`node --import ./apps/worker/dist/otel-bootstrap.js apps/worker/dist/keeper-main.js`),
   `restartPolicyType: ALWAYS`, `drainingSeconds: 30`, **sin healthcheck** (no
   escucha puerto; un healthcheck haría que Railway nunca lo diera por sano).
2. **Claves separadas por construcción**: el servicio keeper usa
   `KEEPER_PRIVATE_KEY` (propia, fondeada con flotante pequeño; el bounty cubre
   el gas), nunca `OPERATOR_PRIVATE_KEY` — `expireDuel` es permissionless, así
   que el vigilante necesita cero permisos de fondos. El gate
   `scripts/check-railway-iac.test.mjs` comprueba que la clave del keeper es
   `preserve()` (nunca literal en IaC) y que `keeper-main.ts` no referencia
   `OPERATOR_PRIVATE_KEY`.
3. **La copia in-worker se apaga** (`ORPHAN_KEEPER_ENABLED=false` en el worker)
   una vez el servicio keeper arranca sano; el flag queda vivo en el schema
   (`env-schema.ts:202`) para el rollback barato.
4. **Procedimiento**: `docs/runbooks/keeper-service.md` (despliegue, chequeo
   post-deploy de 30 s, tabla de fallos, rollback).

## Consecuencias

- **Positiva**: el barrendero de cadena sobrevive a cualquier caída o redeploy
  del worker (borra la clase de fallo sincronizado worker+keeper); el keeper
  tiene ciclo de deploy independiente (cambios en el keeper no reinician WS);
  el nonce del keeper nunca compite con el del operator (claves distintas por
  diseño — sin cola de nonce compartida ni RBF cruzado); minimiza el radio de
  blast-radius de una fuga de clave (la clave del keeper solo puede expirar
  duelos y cobrar el bounty).
- **Negativa**: un proceso más que vigilar (los logs `keeper:*` llegan a Axiom
  con `service.name=keeper`); coste de un segundo contenedor Railway en la
  factura mensual (calculada fracción de un vCPU con 60 s de intervalo —
  órdenes de magnitud por debajo del worker); y una fase de transición donde
  directed: hasta girar `ORPHAN_KEEPER_ENABLED=false`, hay dos instancias
  barriendo (benigno: el contrato arbitra — el segundo `expireDuel` revierte
  con `DuelNotActive` y el keeper lo trata como carrera benigna).
- **Compensación**: se compensa la complejidad de dos servicios con SIMPLICITY
  de contrato — el keeper no gana Redis, ni WS, ni estado en memoria por
  diseño; toda la complejidad de dos instancias se resuelve en la cadena
  (idempotencia del contrato), no en el código.

## Alternativas consideradas

- **Chainlink Automation**: Rechazado — no soporta Ronin/Saigon y deprecado en
  las fechas señaladas (R17.1, fuente oficial docs.chain.link).
- **Gelato**: Rechazado — Saigon testnet SÍ, Ronin mainnet NO (lista oficial de
  49 redes; Wayback 2026-06-07). El paso a mainnet quedaría sin remedy.
- **Inngest / Trigger.dev**: Rechazado — mueven la ruta del dinero a un SaaS
  externo (confianza extra en el path; R17.2 lo marca como aumento PER).
- **BullMQ sobre el Redis del worker**: Diferido — unificaría la primitiva de
  retry + UI, pero el servicio dedicado ya resuelve el fallo de clase y BullMQ
  añadiría dependencia de Redis al barrendero (el keeper actual funciona sin
  Redis on purpose: «cada dependencia que no tiene es una que no puede fallar
  a las 3 a.m.»). Posible ADR futuro solo si el volumen de jobs pendientes lo
  justifica.
- **Mantener la copia in-worker y solo añadir el segundo servicio**: Rechazado
  — correr dos barrenderos a la vez es redundancia de relojes y dobla el ruido
  de logs; el flag de rollback ya cubre la reversión sin costo de código.

## PER — Path Erasure Rate

- **Rutas borradas**: la ruta de ataque «worker caído ⇒ dinero de jugadores
  atrapado en duelo ACTIVE indefinidamente, con única salida la intervención
  humana» desaparece; y «clave del operator compartida con el vigilante»
  desaparece (el keeper usa clave propia sin permisos de fondos: una fuga de
  la clave `KEEPER` borra la capacidad de gastar el escrow, no solo de moverla).
- **Rutas restringidas**: el service keeper no escucha puerto ni expone dominio
  (no hay healthcheck ni dominio en IaC) — el diseño hace imposible el acceso
  entrante; su firma on-chain se limita mecánicamente a `expireDuel` (el
  contrato no le da otra vía y su wallet client solo construye esa llamada).
- **Residual monitorizado**: la ventana «keeper y worker caídos a la vez»
  (Railway caído regional) queda cubierta por el gate del `restartPolicyType:
  ALWAYS` + los logs de arranque en Axiom (query `service.name="keeper"`), y
  por la garantía UUPS: cualquier vigilante externo puede correr `expireDuel`
  permissionless — el eligibility no depende de nuestra infra.
- **Invariantes intactas**: el refund permissionless (ADR-0021: token veraz
  `duel:force_cancelled` con reason `expired`), el bounty de 0,10 USDC
  (ECONOMY.md), y el flag `ORPHAN_KEEPER_ENABLED` como rollback de una línea
  sin cambios de código.

## Referencias

- `rea-research/studies/duel-lifecycle/keeper-durable-operation.md` (R17, gate 15/15)
- `docs/runbooks/keeper-service.md` (despliegue y operación)
- `apps/worker/src/keeper-main.ts` · `apps/worker/Dockerfile.keeper` · `.railway/railway.ts`
- `scripts/check-railway-iac.test.mjs` (7 invariantes del despliegue dual)
