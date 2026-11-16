# autonomia-sistema — que CryptoDuels camine sola: cerrar las cinco dependencias humanas

Origen: análisis de autonomía pedido por el director (2026-11-16). El código ya camina solo y
está verificado en producción (VRF propio ~9,6 s por duelo, escalera ADR-0033, `withdraw()`
no pausable). Lo que no camina solo son cinco dependencias humanas, mapeadas en
`docs/product/PHASES.md` §«El principio de autonomía» y con estado datado en
`PRE-MAINNET-CHECKLIST.md` (B10, B18, C11, B5–B7, D6, B1–B4, A1, C1–C4).

La regla de priorización (PHASES.md v2.3): entre dos tareas de esfuerzo comparable, gana la que
quita más dependencia humana por unidad de esfuerzo. Ese orden es el de las tareas de abajo.

## Specs

- **S1 — «que la infraestructura haga que CryptoDuels camine por sí sola» + «la página debe
  mantener una fluidez 24/7».** Un fallo a las 3 a.m. debe despertar al director sin que nadie
  esté mirando logs. Hoy los logs llegan a Axiom (verificado 2026-10-08) pero ninguna alerta
  verificada llega a un canal que el director lea (B10, B18 = UNKNOWN). Aceptación: una alerta
  de prueba disparada desde el pipeline llega al móvil/canal del director; el pulso de
  `/healthz` se comprueba desde fuera de Railway y avisa si el worker no responde.

- **S2 — «Cuanto más dependa CryptoDuels de nosotros, peor irá el proyecto».** Cada tarea
  cerrada debe dejar el sistema necesitando menos del director que antes. Aceptación: al
  cerrar la feature, la tabla de dependencias de PHASES.md tiene al menos tres filas menos
  (alertas, fee, operator) con su condición del checklist resuelta o PENDING con evidencia.

- **S3 — «te detienes sin construir».** Este documento es el plan; no se ejecuta nada hasta
  autorización explícita del director. Aceptación: ningún archivo de producción cambia al
  cerrar esta tarea de planificación.

- **S4 — el coste del VRF lo paga el jugador, siempre (ADR-0022, checklist C11).** Hoy
  `vrfFeeFallback` pide 0,05 RON y el cumplimiento real cuesta ~0,081 RON (forge ~2,7M gas a
  30 gwei): el keeper subsidia ~0,031 RON por duelo rápido. Aceptación: el valor on-chain se
  recalibra al coste medido (re-medir, no reutilizar la cifra vieja), la UI muestra la reserva
  correcta leyendo `vrfFeeFallback` (ya lo hace, `DuelIntentSection.tsx:228`), y el jugador
  recibe el cambio exacto.

- **S5 — métrica de «camina solo» (Fase 3, criterio 3).** Cero duelos `EXPIRED` por fallo
  técnico en la ventana de operación. Las alertas de S1 vigilan eso mismo, no causas de
  infraestructura: se alerta sobre síntomas que el jugador sufre (duelo no resuelve, retiro
  no llega), no sobre CPU.

## Tasks

| ID | Spec | Tarea | Ruta | Commit |
|---|---|---|---|---|
| T1 | S1, S5 | **Alertas Axiom → canal del director (B10).** Monitors sobre el dataset existente `cryptoduels-worker`, síntoma y no causa, máximo 4: `vrf_fulfill_failed`, duelos `EXPIRED` técnicos, pico de `auth:failed`, saldo RON del operator bajo. Notifier nativo de Axiom (email/Discord/webhook) — sin nueva infra que operar. Evidencia: alerta de prueba recibida en el canal. | config + `docs/runbooks/log-shipping-axiom.md` (extender) | — |
| T2 | S1 | **Pulso externo de `/healthz` (B18).** Monitor de uptime gratuito (UptimeRobot/Better Stack tier free) apuntando al worker de producción, avisos al mismo canal de T1. Cero código; el endpoint existe y responde. | config + runbook | — |
| T3 | S4 | **Calibrar `vrfFeeFallback` (C11).** Re-medir gas de un cumplimiento con forge sobre el coordinador desplegado, fijar el valor on-chain con el script existente `contracts/scripts/set-vrf-fee-fallback.ts`, verificar en un duelo real de Saigon que el jugador paga el coste entero y recibe cambio exacto. | contracts (script ya existe) | — |
| T4 | S2 | **Operator wallet sin manos (B6, B7, D6).** Alerta de saldo bajo (vía T1), procedimiento de rotación de hot-key (extender `operator-wallet-down.md`), y una página de custodia (B5) — esta última necesita decisiones del director: dónde vive la clave, backup. | docs + config | — |
| T5 | S2 | **Ensayo de mainnet (A14, A17).** Deploy script probado contra fork de mainnet y perfil de gas re-medido post-hardfork. Engineering acotado; se hace cuando T1–T3 cierren para tener la red de alertas puesta antes. | contracts | — |

**No son tareas del agente — decisiones del director, en paralelo:** billing de GitHub (sin
CI no hay red de regresiones), DNS de `cryptoduels.gg`/`preview`, base legal (C1–C4), presupuesto
y firma de auditoría externa (A1), signers y threshold del multisig (B1–B4). Ninguna se cierra
sola; su calendario es de terceros, así que arrancan pronto aunque se completen tarde.

## Log

- **L1 (2026-11-16, director):** «Mira, necesito que analices el proyecto y me des una
  conclusión. […] llevo meses intentando pulirlo al máximo para que funcione de la manera más
  autónoma posible. Es decir, que la infraestructura haga que CryptoDuels camine por sí sola,
  porque la página debe mantener una fluidez 24/7 para conectar la billetera, depositar y
  retirar, jugar y listo […] con perspectiva de ingeniero, debería caminar solo casi todo el
  tiempo, así que quiero que analices y me cuentes». Luego: «Cuanto más dependa CryptoDuels de
  nosotros, peor irá el proyecto». Y: «arma un plan con odd-tasks, aplicando mejores prácticas
  y estándares de 2026. Perspectiva ponytail. Y te detienes sin construir».
- **L2 (2026-11-16, análisis):** veredicto — autonomía de código verificada en producción;
  la brecha es de sistema: alertas no verificadas (B10/B18), subsidio por duelo (C11), operator
  wallet con manos (B5–B7, D6), firma única (B1–B4), terceros (A1, C1–C4). Prioridad por
  autonomía-ganada-por-esfuerzo: alertas primero porque hacen seguras a las demás.
