# Feature: rediseño completo de producto (design v2 — "Arena & Ledger")

**Creado:** 2026-10-18 · **Rama:** `design/v2-redesign`
**Origen:** petición del director (ver Log L1).

## Specs

- **S1** — "Quiero que hagas un rediseño completo de mi proyecto"
- **S2** — "todo lo que produzcas debe tener calidad de producción, no de prototipo ni demo"
- **S3** — "el proyecto debe estar diseñado para soportar miles y decenas de miles de jugadores activos diarios con miles de concurrentes en picos"
- **S4** — "debes justificar las decisiones de arquitectura bajo esa carga, siempre hablando en términos simples hacia mí"
- **S5** — "Usa las versiones y prácticas vigentes de cada tecnología (best practices y mejores estándares de 2026 de cualquier área), sin nada deprecado ni legacy"
- **S6** — "aplica tanto estándares del gaming clásico como del gaming web3"

## Tasks

| ID | Tarea | Specs | Ruta | Evidencia |
| --- | --- | --- | --- | --- |
| T1 | Fundamentos: tokens (color día/noche, tipografía, espacio, radios, elevación, movimiento) + página de fundamentos | S2, S5 | inline | `DS1 — Fundamentos` (30 variables) |
| T2 | Biblioteca de componentes maestros (botones, inputs, chips, tier, juego, player pod, duel ticket, nav, tabla, modal, toast, vacíos) | S2, S6 | inline | `DS2 — Componentes` (9 secciones) |
| T3 | Landing pública: hero, juegos, cómo funciona, fairness/VRF, escala, economía, FAQ, CTA y footer | S1, S6 | inline | Frames 13–16 |
| T4 | Lobby + rail de tiers + catálogo de juegos | S1, S6 | inline | Frames 01, 11 |
| T5 | Matchmaking (buscando/encontrado), duelo en vivo/VRF, resultados win/lose | S1, S6 | inline | Frames 02–06 |
| T6 | Wallet: overview, depósito, retiro (estados de dinero veraces) | S1, S5 | inline | Frames 07–09 |
| T7 | Historial, modales (conectar wallet), estados vacíos | S2 | inline | Frames 10, DS2 (modal/toast/vacío) |
| T8 | Shell móvil: lobby, duelo en vivo, wallet (390×844) | S3, S5 | inline | Frames 17–19 |
| T9 | Documento de entrega: racional de arquitectura/escala + tokens a Tailwind v4 | S3, S4 | inline | `design/HANDOFF-v2.md`, `design/README.md` |

## Log

**L1** (verbatim) — "Quiero que hagas un rediseño completo de mi proyecto: Contexto: CryptoDuels es una plataforma web3 profesional, un proyecto serio y de largo plazo, el proyecto de mi vida; todo lo que produzcas debe tener calidad de producción, no de prototipo ni demo, y aunque la previsión inicial es suave con pocos jugadores, el proyecto debe estar diseñado para soportar miles y decenas de miles de jugadores activos diarios con miles de concurrentes en picos gracias a un trabajo expecional de ingeniería, por lo que debes justificar las decisiones de arquitectura bajo esa carga, siempre hablando en términos simples hacia mí. Usa las versiones y prácticas vigentes de cada tecnología (best practices y mejores estándares de 2026 de cualquier área), sin nada deprecado ni legacy, y aplica tanto estándares del gaming clásico como del gaming web3"

**L2** — Decisión de alcance: el rediseño se entrega en el master activo,
`design/cryptoduels-master.pen`. El master v1 se conserva dentro del mismo documento
como `99 — Archivo v1 (no editar)`, movido a `x = 20 000` sin borrar nada.

**L3** — Dirección visual aprobada por el director en el brief: dos climas (día
editorial para el landing, noche para el producto), un solo acento bermellón, Archivo +
Geist + Geist Mono, y el *Duel Ticket* como objeto firma. Se documenta el racional
completo en `design/HANDOFF-v2.md`.

**L4** — Evidencia de cierre: `cryptoduels-master.pen` guardado desde pen.dev
(2,0 MB, 23 frames, 30 variables, `version 2.21`). Verificado por parseo JSON y por
captura de cada frame. Los supuestos de backend (gas patrocinado, ids de VRF y bloque
en el historial, export CSV) quedan listados como requisitos en el handoff.

**L5** — Commit del entregable: `dffaad98` en `design/v2-redesign`
(`feat(web): redesign product and landing with Arena & Ledger`). Incluye master,
handoff y README. `design/cryptoduels.lib.pen` queda sin tocar y sin commitear: no
forma parte de este cambio.

**L6** — Revisión nativa (RDD on): `assess` devuelve `medium` con
`nativeRisk: unassessable` porque el árbol tiene un archivo no rastreado
(`design/cryptoduels.lib.pen`). El plan resultante es verificación del escritor, sin
verificador independiente y sin `reviewDue`. No se inicia linaje de revisión: el
cambio es un artefacto de diseño, no comportamiento en runtime.
