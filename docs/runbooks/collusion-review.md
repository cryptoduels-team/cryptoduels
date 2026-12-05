# Runbook: revisión de colusión (P-BW/P-BX)

> **Clase: R (recetario)** · 2026-12-05 · Origen: T1 del traspaso REA (R21.1)

Severidad: SEV3 (evidencia, no incidente activo). Audiencia: guardia + director.
La alerta `collusion-report` (Axiom, warning) avisa que el detector P-BW marcó
pares para revisión. **El código no sanciona** — esto es el procedimiento del
Paso B (P-BX), la revisión humana con la escalera de PokerStars: recomendación →
segunda revisión → mayoría si difieren.

## Qué mirar

1. Abrir Axiom y leer el payload de `collusion:report`:
   ```apl
   ['cryptoduels-worker'] | where ['attributes.action'] == 'collusion:report'
   ```
   Cada fila de `topPairs` trae `p1`, `p2` (direcciones lowercase canónicas,
   ordenadas — {A,B} === {B,A}), `count` (repeticiones en la ventana de
   7 días) y `lastSeenAt`.
2. `totalObservations` es el tamaño de la ventana del detector (cap 10 000
   observaciones). Si está clavada en 10 000, el par abusador puede estar
   siendo expulsado por FIFO: subir `MEMORY_PAIR_CAP` es un cambio de una
   constante con su test (C.5), decisión del director.

## Cómo juzgar cada par (checklist en orden)

Para cada par marcado, en este orden:

1. **¿Se repite?** — `count ≥ 2`. Con count 2-3 y sin rastros de expedición
   on-chain conjunta, probable ruido (sala pequeña con pocos jugadores):
   archivar.
2. **¿Comparten huella on-chain?** — buscar las dos direcciones en el
   explorer de Saigon: fondeo desde el mismo remitente, timestamps de depósito
   casi idénticos, o mismo patrón de gas. Huella compartida + count alto =
   caso fuerte.
3. **¿El patrón temporal es el de un solo dueño?** — ambos en cola dentro de
   segundos de diferencia, repetidamente, en el mismo tier+game (el payload
   del detector agrupa por par, no por tier: mirar los `mm:matched` de las
   últimas 24 h con esas dos `ambas direcciones`).
4. **¿Hay dinero movido?** — si el par perdió duelos entre sí (volume
   laundering), el daño es pagos de incentivos por volumen fabricado. Si el
   par nunca tocó incentivos (aún no existen), archivar con nota.

## Qué hace el revisor tras juzgar

- **Ruido**: no action; el par envejece fuera de la ventana de 7 días solo.
- **Caso fuerte PRE-incentivos**: registrar en el ledger de
  `docs/escaped-defects.md` NO aplica (no es defecto escapado); el lugar es
  la fila del registro de revisión del director (no hay ledger de colusión
  en el repo todavía — crearlo es decisión del director si hay ≥ 1 caso real).
- **Caso fuerte CON incentivos activos** (modelo futuro): congelar el pago
  del par, segunda revisión (P-BX: nadie sanciona solo), y si difieren,
  tercera. Nunca ban automático: el detector es UNA señal, no un juez.

## Umbral y calibración

`PAIR_TTL_MS` (7 días) y `MEMORY_PAIR_CAP` (10k) viven en
`apps/worker/src/matchmaking/collusion-detector.ts` con sus tests (C.4, C.5).
La anticipación es calibrar con tráfico real: ningún umbral aquí es una
cifra contra tráfico medido (mismo estándar que los umbrales de
`operator-wallet-custody.md` §3). Cambio de umbral = cambiar la constante +
ajustar el test que la fija.

## Lo que este runbook NO resuelve

- Multi-cuenta por IP/dispositivo (fila 4 de SECURITY.md §Colusión): la
  señal es de infraestructura, no de emparejamiento — un ledger de IP-hash
  por sesión es otro trabajo, pendiente de decisión del director.
