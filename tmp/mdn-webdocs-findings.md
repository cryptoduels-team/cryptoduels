# Hallazgos de @MozDevNet relevantes para CryptoDuels

Fuente: x.com/MozDevNet (58 publicaciones analizadas, 2026-03-28)

## Implementados (PR #90)

### content-visibility: auto
Aplicado a: landing sections (Games, HowItWorks, Stats, CTA, Footer) + history table body.
Renderizado diferido off-screen — ganancia de rendimiento gratuita.

### CSS Containment (contain: layout style paint)
Aplicado a: GameCard, TierCard, ResultState, TableRow.
Browser optimiza subarboles independientemente.

### accent-color: var(--accent)
Aplicado en :root. Tematiza checkboxes, radios, range inputs nativos.

### aria-orientation + roles semanticos
TierGrid: role="radiogroup" aria-orientation="horizontal"
FilterBar: role="toolbar" aria-orientation="horizontal"
Game modes: role="radiogroup" aria-orientation="vertical"

### useScrollEnd hook
Creado en shared/hooks/useScrollEnd.ts. Hook nativo para evento scrollend.
No integrado en componentes aun — listo para lazy loading / analytics.

### Audit: structuredClone() + Set methods
0 instancias de JSON.parse(JSON.stringify) — codebase limpio.
0 candidatos para Set.intersection/union/difference — no aplica.

---

## Pendientes para futuro

### 1. Navigation API — sucesor moderno de History API
Diseñado para SPAs. Control centralizado de navegacion con eventos detallados
y gestion de ciclo de vida basada en promesas. Podria reemplazar `useRouter`
de Next.js para transiciones lobby → matchmaking → duel con mas control.
- MDN: Navigation API docs

### 2. `scrollend` event — saber cuando el usuario termina de hacer scroll
Se dispara cuando el scroll se completa (gesto terminado + posicion estable).
Util para lazy loading en historial de duelos, analytics de scroll en landing.
- MDN: Document/scrollend_event

### 3. CSS `content-visibility: auto` — renderizado diferido off-screen
Difiere el renderizado de elementos fuera de pantalla, los renderiza al aparecer.
Cargas iniciales mas rapidas, mejor scroll performance. Aplicable al historial
de duelos (tabla larga) y la landing page (secciones below the fold).
- MDN: content-visibility

### 4. CSS Containment (`contain`) — aislar subarboles del DOM
Permite al browser optimizar subarboles independientemente. Mejor rendimiento
en paginas grandes, componentes modulares. Habilita container queries.
Aplicable a GameCards, TierGrid, DuelResult como componentes aislados.
- MDN: CSS Containment

### 5. CSS Custom Highlight API — resaltar texto sin modificar el DOM
Estiliza rangos de texto arbitrarios. Util para busqueda en historial de duelos
(highlight del termino buscado) o anotaciones en resultados.
- MDN: CSS Custom Highlight API

### 6. `HTMLDialogElement.requestClose()` — cierre con interceptacion
A diferencia de `.close()` que cierra inmediatamente, `requestClose()` dispara
un evento close primero, permitiendo confirmar o animar antes de cerrar.
Aplicable a modales de confirmacion (forfeit, withdraw, disconnect).
- MDN: HTMLDialogElement.requestClose()

### 7. JavaScript Set methods — operaciones de conjuntos nativas
`set.union()`, `set.intersection()`, `set.difference()`. Util para filtros
en historial (interseccion de filtros activos), matchmaking (jugadores
en cola - jugadores en duel = disponibles).
- MDN: Set methods

### 8. `Promise.try()` — envolver callbacks sync/async uniformemente
Nuevo metodo estatico que envuelve cualquier callback en una Promise.
Simplifica manejo de errores en cadenas mixtas sync/async (ej: resolvers
de juegos que pueden ser sync o async segun el tipo).
- MDN: Promise.try()

### 9. CSS `anchor-scope` — anclar tooltips/popovers al componente correcto
Previene que tooltips se anclen al elemento equivocado en componentes repetidos.
Baseline 2026. Util para tooltips en TierGrid, GameCards, historial.
- MDN: anchor-scope

### 10. URL Pattern API — matching de URLs sin reinventar routing
Matchea y extrae partes de URLs con wildcards, grupos nombrados, regex.
Podria simplificar validacion de URL params en matchmaking/duel pages.
- MDN: URL Pattern API

## Conocimiento general util

### 11. CSS `aspect-ratio` — sin hacks de padding
Ya lo usamos en el canvas de Pong (`aspectRatio: '8 / 5'`). Confirmado
como la practica correcta vs los viejos padding hacks.

### 12. `accent-color` — colorear form controls nativos
Una propiedad CSS para checkboxes, radios, range inputs, progress bars.
Si usamos inputs nativos en el futuro, evita custom components.

### 13. CSS `subgrid` — alineacion de grids anidados
Hijos participan en la grid del padre. Baseline 2023.
Aplicable a TierGrid o layouts de lobby si necesitamos alineacion cruzada.

### 14. Compression Streams API — compresion nativa en browser
gzip/deflate sin librerias. Potencialmente util para comprimir payloads
WebSocket en produccion (paddle:move a 20Hz en Pong).

### 15. `RegExp.escape()` — escapar input de usuario para regex
Si implementamos busqueda en historial con regex, esto previene inyeccion.

### 16. Interop 2026
Apple, Google, Igalia, Microsoft, Mozilla trabajan en 20 areas nuevas
de compatibilidad cross-browser. Relevante para saber que APIs son seguras.

### 17. Temporal API — manejo de fechas/zonas horarias nativo
Reemplazo de Date. Zonas horarias, aritmetica de fechas, duraciones, parsing
ISO sin errores. Cuando implementemos historial real con timestamps on-chain,
Temporal sera mas robusto que Date para mostrar "hace 2 horas" en zona local.
- MDN: Temporal API

### 18. CSS View Transitions — animaciones entre paginas sin reload
Transiciones tipo SPA para apps multi-pagina. Podria usarse para transiciones
lobby → matchmaking → duel con animaciones fluidas nativas del browser
sin depender 100% de Framer Motion para las transiciones de ruta.
- MDN: View Transitions API

### 19. Web Workers — JS en background sin bloquear UI
Offload tareas pesadas al background. Aplicable a: chess engine analysis
(Stockfish WASM en worker para anti-cheat post-game), compresion de
payloads WS, o calculo de estadisticas de historial sin bloquear el hilo principal.
- MDN: Web Workers API

### 20. `structuredClone()` — clon profundo nativo
Reemplaza `JSON.parse(JSON.stringify(...))`. Clon limpio sin perdida de datos.
Util para clonar estado de juego (PongState, chess board state) sin los
bugs de serialize/deserialize (pierde Date, RegExp, undefined, etc).
- MDN: structuredClone()

### 21. `<details name="">` — acordeones nativos sin JS
El atributo `name` agrupa `<details>` como acordeon exclusivo (solo uno
abierto a la vez). Soporte cross-browser. Podria usarse en FAQ de landing,
o en panel de configuracion de juego sin componentes custom.
- MDN: details name attribute

### 22. `Element.moveBefore()` — mover nodos DOM sin perder estado
Mueve un elemento en el DOM sin destruirlo y recrearlo. Preserva focus,
animaciones, iframes. Podria ser util para reordenar elementos de UI
(ej: mover el chat de posicion) sin perder estado interno.
- Firefox 144 release notes

### 23. `aria-orientation` — guiar tecnologias asistivas
Indica si un componente es horizontal o vertical. Aplicable a sliders
(tier selection), tabs (historial filtros), treeviews.
- MDN: aria-orientation

### 24. `::highlight` pseudo-element — estilizar highlights custom
Permite customizar como aparecen los highlights de texto via Highlight API.
Complementa la Custom Highlight API (hallazgo #14) para busqueda en historial.
- MDN: ::highlight

## No relevante para CryptoDuels

- `Atomics.pause()` / `Atomics.waitAsync()` — SharedArrayBuffer/workers, no aplica
- `Float16Array` — precision numerica especifica, no aplica
- `rcap` CSS unit — tipografia avanzada CJK, no aplica
- `text-autospace` — espaciado CJK/Latin, no aplica
- `print-color-adjust` — impresion, no aplica
- `ClipboardItem.supports()` — clipboard MIME types, no aplica por ahora
- `<hue>` CSS data type — ya usamos oklch via tokens, no necesitamos bajo nivel
- `sign()` / `abs()` CSS — funciones matematicas CSS, uso muy nicho
- Firefox release notes (144, 145, 146, 147) — especificas de Firefox
- `CustomStateSet` — custom elements states, no usamos web components
- `Atomics.waitAsync()` — SharedArrayBuffer, no aplica
- SVG `k1` attribute — filtros SVG avanzados, no aplica
- User-Agent header — fingerprinting, informativo
- MDN community calls/surveys — comunidad, no tecnico
- Semantic HTML guide — ya lo seguimos (CLAUDE.md: "HTML semantico obligatorio")
- CSS box model exercises — fundamentos, no aplica
- `fetch()` streams for progress — limitaciones documentadas por Jake Archibald
