# ws-auth-hardening — cerrar los 3 hallazgos medium de la auditoría

Origen: auditoría full `run-1` (34 agentes) sobre `777063837`. Artefactos:
`C:/Users/chris/security-audit-skill/cryptoduels/run-1/REPORT.md` y `FINDINGS-DETAIL.md`.
Los tres hallazgos son de severidad medium y ninguno mueve fondos: afectan al
front door del WebSocket, a la coherencia del emparejamiento y al dominio de
autenticación.

## Specs

- **S1 — límite de ritmo antes de autenticar.** «Antes de autenticar, cada mensaje
  WebSocket va directo al verificador sin pasar por el cubo de tokens — ese control
  solo existe después de autenticar.» El arreglo pedido: «una llamada a checkRateLimit
  en la rama no autenticada de server.ts — primitivos que ya existen.» Norma que se
  restaura: `docs/product/SECURITY.md` §B2 — «token bucket por conexión y por tipo de
  mensaje (ws/rate-limiter.ts): global 60 msg/min; … 3 violaciones → close 4003».
  Aceptación: un socket sin autenticar que supera el cupo recibe el error y, a la
  tercera violación, se cierra con 4003; el flujo legítimo (nonce → firma → auth)
  sigue funcionando en el primer intento.

- **S2 — emparejamiento vivo no es estado obsoleto.** «La recuperación de "estado
  obsoleto" borra emparejamientos vivos. … El registro que distingue ambos casos
  existe en Redis y esta ruta no lo consulta; otra ruta sí.» El arreglo pedido:
  «leer el pending-match antes de limpiar y devolver PAIRING_IN_PROGRESS.» Norma que
  se restaura: `packages/shared`/`pending-match.ts` — «It is deliberately *not* the
  duel state (`mm:duel:{address}`)… A proposal is a proposal» y ADR-0026 (el
  emparejamiento es un baile de tres pasos con ventana real). Aceptación: con
  `mm:pending:{addr}` vivo, `queue:join` NO llama a `clearDuel`, no re-encola y
  responde `PAIRING_IN_PROGRESS`; sin pending, el camino de limpieza de hoy se
  mantiene intacto.

- **S3 — el dominio de autenticación es exacto.** «El dominio de autenticación acepta
  todo *.vercel.app. Cualquiera puede crear un proyecto gratis en Vercel y alojar una
  página que pasa el check de dominio SIWE del worker.» El arreglo pedido: «separar
  las dos listas (SIWE exacto: cryptoduels.gg; origins WS conserva el wildcard para
  previews) — cambio de una línea + un test». Norma que se restaura: ERC-4361
  (`domain` = «the domain that is requesting the signing»; el antiphishing del
  estándar depende de que la billetera muestre un origen conocido) y
  `docs/security/threat-model.md` B2 CSWSH (allowlist estricta). Aceptación: por
  defecto `isAllowedDomain('cualquier.vercel.app') === false` y
  `isAllowedOrigin('https://cualquier.vercel.app') === true`; los hosts de producción
  (`cryptoduels.gg`, `www.cryptoduels.gg`) y el desarrollo (`localhost:3000`) siguen
  autenticando. Consecuencia aceptada y documentada: un preview de Vercel deja de
  poder iniciar sesión salvo que su hostname se declare explícitamente.

## Tasks

| ID | Spec | Ruta | Archivos | Commit |
|---|---|---|---|---|
| T1 | S1 | worker · WS server | `apps/worker/src/ws/rate-limiter.ts`, `apps/worker/src/ws/server.ts` + tests | `8f7cf3675` |
| T2 | S2 | worker + shared · matchmaking | `apps/worker/src/ws/commands/join-queue.ts`, `packages/shared/src/types/ws-error-codes.ts`, `packages/shared/src/schemas/ws-messages.ts` + tests | `aba081129` |
| T3 | S3 | worker · config | `apps/worker/src/config/env-schema.ts`, `apps/worker/src/config/env-validator.ts` + tests | `9d5588eb2` |
| — | docs | runbook QA | `docs/runbooks/qa-saigon-railway-setup.md` | `104b7ff82` |

Cada task: test en rojo primero, fix, test en verde, suite del paquete. Docs
(`SECURITY.md` §B2, `threat-model.md` B2) se sincronizan en el commit que cambia la
conducta, con su fila y fecha en `docs/README.md`.

## Log

L1 (director, verbatim):

> Run the enforce-skills (v5.1.0) skill loader for the task: Procede con:  Los 3 confirmados (medium)
>
>  1. La puerta de entrada no tiene límite de ritmo. Antes de autenticar, cada mensaje WebSocket
>  va directo al verificador sin pasar por el cubo de tokens — ese control solo existe después de
>  autenticar. Los úmites que hay son de conexiones (3 por IP) y de tiempo (10 s), no de mensajes:
>  cada auth:siwe con forma válida hace gastar al worker una verificación criptográfica + Redis,
>  sin coste para el atacante. Con miles de jugadores concurrentes, un botnet degrada el login
>  para todos. Arreglo: una llamada a checkRateLimit en la rama no autenticada de server.ts —
>  primitivos que ya existen.
>
>  2. La recuperación de estado obsoleto" borra emparejamientos vivos. Cuando el jugador se reconecta
>  y el sistema cree que está en un duelo obsoleto, limpia la marca en Redis y lo re-encola. Pero
>  esa marca también es el estado legítimo de un emparejamiento cuyo createDuel aún no se mina
>  (ventana de 5-30 s). El registro que distingue ambos casos existe en Redis y esta ruta no lo
>  consulta; otra ruta sí. Consecuencia: dos sagas compiten, el contrato revierte la perdedora
>  (los fondos están a salvo), pero se quema gas del operador y se rompen emparejamientos —
>  repetible a voluntad por un jugador malicioso. Arreglo: leer el pending-match antes de limpiar
>  y devolver PAIRING_IN_PROGRESS. 3. El dominio de autenticación acepta todo *.vercel.app.
>  Cualquiera puede crear un proyecto gratis en Vercel y alojar una página que pasa el check de
>  dominio SIWE del worker. Una firma de una víctima despistada = 30 minutos de sesión autenticada
>  con su cuenta: colas y duelos con su USDC. La raíz es de diseño: dominios de autenticación y
>  origins de preview comparten un mismo wildcard, siendo dos preocupaciones distintas. Arreglo:
>  separar las dos listas (SIWE exacto: cryptoduels.gg; origins WS conserva el wildcard para
>  previews) — cambio de una línea + un test". Aplica mejores prácticas y estándares de 2026.

L2 (corrección de mecanismo, medida): la auditoría decía «cada mensaje» sin límite; el
bucle real es más estrecho y conviene dejarlo escrito. Cada handler de auth cierra con
4001 al fallar, pero el handler es **asíncrono** y `server.ts` no lo espera, así que una
ráfaga sí lanza verificaciones concurrentes. Medido con el arnés real: 10 mensajes con
forma válida ⇒ 5 pasan el cubo, 3 violaciones ⇒ `RATE_LIMITED` ×3 y cierre **4003**;
estable en tres ejecuciones. Quitar la llamada en `server.ts` pone el test en rojo.

L3 (desvío de superficie en T2): el escritor tocó dos archivos fuera de su lista —
`ws/send-messages.ts` (el mapa `ERROR_CODE_MAP` es `Record<ErrorCode, …>`, así que el
código nuevo lo exige) y `__tests__/factories/handler-deps.ts` (añadir `hgetall` al mock
de Redis, sin lo cual el guard revienta en toda la suite). Ambos mínimos y necesarios:
se aceptan como desvío consciente, no como descuido.

L4 (bloqueo): `apps/worker/.env.example` está protegido por la política de seguridad y
no se puede editar desde aquí; su comentario aún muestra el comodín viejo. Requiere la
mano del director o permiso explícito.
