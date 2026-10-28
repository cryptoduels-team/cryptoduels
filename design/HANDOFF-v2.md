# CryptoDuels — Design v2 · "Arena & Ledger"

Documento de entrega del rediseño completo. Fuente de verdad visual:
[`cryptoduels-master.pen`](./cryptoduels-master.pen) (23 frames, 34 variables, eje de temas
`mode: [dark, light]`).

---

## 1. Qué se entregó

| Bloque | Frames |
| --- | --- |
| Sistema | `00 — Cover`, `DS1 — Fundamentos`, `DS2 — Componentes` |
| Producto | Arena/Lobby, Matchmaking (buscando, encontrado), Duelo (resolviendo, victoria, derrota), Billetera (resumen, depósito, retiro), Historial, Juegos, Práctica |
| Público | Landing en 4 secciones (hero, juegos y proceso, transparencia y economía, FAQ y cierre) |
| Móvil | Lobby, duelo en vivo, billetera (390 × 844) |
| Archivo | `99 — Archivo v1 (no editar)` conserva las 21 pantallas anteriores |

Todas las pantallas son 1440 × 900 salvo el landing (frames de sección) y móvil
(390 × 844). La UI está en español (es-ES); el código y los tokens, en inglés.

---

## 2. Dirección: dos climas, un sistema

**La misma retícula, el mismo acento y la misma tipografía en dos climas.**

- **Día (landing):** hueso cálido `#F4F0E7`, tinta `#14160F`, bermellón `#F4552B`.
  Es la superficie de la confianza: editorial, sobria, sin el ruido visual típico
  del cripto. Ahí el visitante decide si deposita dinero.
- **Noche (producto):** tinta verde-negra `#080A09`, superficies que se separan por
  luminancia y un solo acento. Es la superficie de la concentración: sesiones
  largas, cifras que se leen de un vistazo, menos fatiga.

Un visitante anónimo pesa menos que un jugador en duelo, pero el producto necesita
lo contrario: contraste alto y densidad. Separar los climas evita el compromiso
mediocre de "un dark mode para todo".

**Principios que gobiernan las pantallas**

1. **Una cifra manda.** Bote, saldo y temporizador usan cifras tabulares; nunca se estiman.
2. **El dinero se prueba.** Todo estado financiero enlaza a su transacción.
3. **La velocidad es estética.** 120–240 ms, sin rebotes; el resultado se revela.
4. **Nada decora lo que no informa.** Un acento por pantalla; el resto es jerarquía.

**Firma visual:** el *Duel Ticket* (muescas + perforación) es el mismo objeto en
matchmaking, duelo, resultado e historial. Cambia el estado, no la forma.

---

## 3. Tokens

**Un token por rol, dos valores por clima (2026-10-28).** El documento declara el eje
`themes: { mode: [dark, light] }` con `dark` como valor por defecto, así que el producto
no necesita declarar nada y el landing opta por el clima día con `theme: { mode: "light" }`
en su frame raíz. Los siete roles con dos valores son `background`,
`background-surface`, `background-card`, `background-elevated`, `text-primary`,
`text-secondary` y `line`.

Las tablas siguientes listan la **paleta cruda** de la que salen esos valores; los nombres
`ink-*`, `bone-*` y `paper-*` siguen declarados porque `DS1 — Fundamentos` los muestra como
especimen y porque `99 — Archivo v1` no se toca. En pantallas, un nodo usa el rol, nunca el
nombre crudo. Las islas nocturnas dentro del landing (el `Hero Ticket`) declaran
`theme: { mode: "dark" }` de forma explícita.

### 3.1 Noche (producto)

| Token | Valor | Uso |
| --- | --- | --- |
| `--ink-950` | `#080A09` | Fondo de página |
| `--ink-900` | `#0B0F0D` | Shell, barra, panel |
| `--ink-850` | `#0E1311` | Tarjeta |
| `--ink-800` | `#141A17` | Panel elevado, selección |
| `--line` | `#202824` | Borde 1 px |
| `--line-strong` | `#2F3A35` | Borde activo |
| `--text-primary` | `#F4F7F5` | 17.9:1 sobre `ink-900` |
| `--text-secondary` | `#A6B0AA` | 8.6:1 |
| `--text-muted` | `#7E8A84` | 5.4:1 (mínimo AA) |
| `--brand` | `#F4552B` | Acción y foco · 5.7:1 |
| `--brand-hover` | `#FF6B45` | Hover |
| `--win` | `#3DDC97` | Ganancia · 10.9:1 |
| `--loss` | `#FF6B7A` | Pérdida · 7.0:1 |
| `--usdc` | `#5AA2F0` | Activo USDC · 7.2:1 |
| `--warn` | `#F5A524` | Cola / atención · 9.5:1 |

### 3.2 Día (público)

`--bone #F4F0E7` · `--bone-2 #EAE4D6` · `--bone-line #D8D1BF` ·
`--paper-ink #14160F` (16.4:1) · `--paper-muted #5F6459` (5.6:1) · mismo `--brand`.

### 3.3 Tipografía

| Rol | Fuente | Escala |
| --- | --- | --- |
| Display | **Archivo** 700/800, tracking −3 % a −4.5 % | 118 / 78 / 64 / 48 / 38 / 30 / 22 / 17 |
| Texto | **Geist** 400/500/600 | 18 / 16 / 14 / 13 / 12 / 11 |
| Cifras | **Geist Mono** 500, `font-variant-numeric: tabular-nums` | 58 / 46 / 38 / 34 / 16 / 13 / 10 |

Regla: toda cifra que cambia (saldo, bote, temporizador, hash) va en mono tabular.
Un número que baila al actualizarse destruye la confianza.

### 3.4 Espacio, rejilla, radio

- Base **4 pt**: 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 / 96 / 128.
- Contenedor **1280 px**, 12 columnas, canal 24, márgenes 80 (desktop) y 20 (móvil).
- Radios: **6** (control), **10** (tarjeta), **16** (panel), **24** (héroe), **999** (pill).
- Altura táctil mínima **44 px**. Foco visible **2 px** `--brand` con offset 2.

### 3.5 Movimiento

| Uso | Duración | Curva |
| --- | --- | --- |
| Interacción (hover, press) | 120 ms | `ease-out` |
| Entrada de tarjetas/filas | 180 ms | `cubic-bezier(.2,.7,.3,1)` |
| Modales y hojas | 240 ms | `cubic-bezier(.2,.7,.3,1)` |
| Revelado de resultado | 420 ms | `cubic-bezier(.2,.8,.2,1)` |

`prefers-reduced-motion`: solo opacidad, sin desplazamientos. Ninguna animación
mueve layout (protege CLS).

---

## 4. Traducción a Tailwind v4

Sustituir el contenido de `apps/web/app/tokens/base.css` y `theme.css` por esta
base (mantiene los nombres actuales donde ya existen para no romper clases):

```css
/* base.css — día y noche en un solo contrato */
:root {
  --ink-950: #080a09; --ink-900: #0b0f0d; --ink-850: #0e1311; --ink-800: #141a17;
  --line: #202824; --line-strong: #2f3a35;
  --text-primary: #f4f7f5; --text-secondary: #a6b0aa; --text-muted: #7e8a84;
  --brand: #f4552b; --brand-hover: #ff6b45; --brand-ink: #120603;
  --win: #3ddc97; --loss: #ff6b7a; --usdc: #5aa2f0; --warn: #f5a524;

  --bone: #f4f0e7; --bone-2: #eae4d6; --bone-line: #d8d1bf;
  --paper-ink: #14160f; --paper-muted: #5f6459;

  --radius-sm: 6px; --radius-md: 10px; --radius-lg: 16px; --radius-xl: 24px;
}

/* El producto vive en noche; el landing opta por día. */
[data-theme="day"] {
  --background: var(--bone);
  --background-surface: var(--bone-2);
  --text-primary: var(--paper-ink);
  --text-secondary: var(--paper-muted);
  --line: var(--bone-line);
}
:root:not([data-theme="day"]) {
  --background: var(--ink-950);
  --background-surface: var(--ink-900);
  --background-card: var(--ink-850);
  --background-elevated: var(--ink-800);
}
```

```css
/* theme.css */
@theme inline {
  --color-background: var(--background);
  --color-surface: var(--background-surface);
  --color-card: var(--background-card);
  --color-elevated: var(--background-elevated);
  --color-line: var(--line);
  --color-line-strong: var(--line-strong);
  --color-foreground: var(--text-primary);
  --color-muted-foreground: var(--text-secondary);
  --color-subtle: var(--text-muted);
  --color-brand: var(--brand);
  --color-brand-hover: var(--brand-hover);
  --color-brand-ink: var(--brand-ink);
  --color-win: var(--win);
  --color-loss: var(--loss);
  --color-usdc: var(--usdc);
  --color-warn: var(--warn);
  --color-bone: var(--bone);
  --color-bone-2: var(--bone-2);
  --color-bone-line: var(--bone-line);
  --color-paper-ink: var(--paper-ink);
  --color-paper-muted: var(--paper-muted);
  --font-display: var(--font-archivo), sans-serif;
  --font-sans: var(--font-geist), system-ui, sans-serif;
  --font-mono: var(--font-geist-mono), monospace;
  --radius-sm: var(--radius-sm);
  --radius-md: var(--radius-md);
  --radius-lg: var(--radius-lg);
  --radius-xl: var(--radius-xl);
}
```

```tsx
// app/layout.tsx — una sola carga de fuentes, subset latin, display swap
import { Archivo, Geist, Geist_Mono } from "next/font/google";
const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo", weight: ["600","700","800"] });
const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
// <html className={`${archivo.variable} ${geist.variable} ${geistMono.variable}`}>
```

```tsx
// landing: el grupo de rutas públicas declara el clima
// app/(marketing)/layout.tsx
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <div data-theme="day" className="bg-background text-foreground">{children}</div>;
}
```

Formato de cifras (una sola utilidad, nunca concatenar a mano):

```ts
export const usdc = new Intl.NumberFormat("es-ES", {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});
```

---

## 5. Componentes y estados

`DS2 — Componentes` contiene los maestros y **todos sus estados dibujados**:
primario / secundario / ghost / destructivo, normal / hover / foco / deshabilitado /
cargando; campos con valor, error y helper; chips de estado, tier y familia; tier
cards; game cards; player pod; Duel Ticket; nav; tabla; modal; toast; vacío.

Regla de estado: **color + texto**, nunca solo color. Un chip de "GANASTE" lleva
punto verde y palabra; una captura en blanco y negro sigue siendo legible.

### Estado de la biblioteca (2026-10-28)

**10 componentes reutilizables, 0 instancias.** Los maestros existen (botones, tier card,
player pod, Duel Ticket, nav bar, modal y la familia `Button/Primary` S/M/L añadida en
`02.11 — Familias de acción`), pero las pantallas siguen dibujando su propia versión.
Eso no es un descuido pendiente de barrer: medido, las 26 llamadas a la acción de las 16
pantallas usan **12 combinaciones distintas de altura y padding** (34–54 px, 14–28).
Instanciarlas una a una pediría unos ocho overrides por nodo; el paso que falta es
**normalizar la escala** y después instanciar, y eso cambia píxeles aprobados.

La escala propuesta, que la sección `02.11` ya materializa: **36 / 44 / 52 px**. El 44 no
es un número elegido a gusto: es la altura táctil mínima que fija §3.4, así que el tamaño
mediano debe ser el mínimo usable y el pequeño queda para secundarias de escritorio.

**La regla que hace útil la biblioteca:** un componente se instancia con `ref` y se ajusta
con `descendants`; una instancia que necesita ocho overrides no es una instancia, es una
copia con ceremonia. Si un botón necesita otro tamaño, entra un tamaño en la escala, no un
override.

---

## 6. Decisiones de diseño para escala (en simple)

Estas decisiones son de **interfaz**, pero existen porque el sistema tiene que
sostener decenas de miles de jugadores diarios y miles de concurrentes en pico.
Ninguna exige reescribir el backend; varias sí exigen respetar contratos que ya
existen.

1. **El dinero tiene tres estados, no dos.** Pendiente → confirmado → fallido, y
   cada uno con recibo. Con miles de personas operando a la vez, la UI no puede
   quedarse bloqueada esperando una confirmación: muestra "en proceso" y se
   reconcilia. El peor error posible es afirmar un pago que no ocurrió.
2. **El contrato es la única verdad.** La UI no calcula premios "a ojo": muestra
   el bote y el pago que vienen del evento/estado on-chain. Si el número no está
   confirmado, se muestra como estimación explícita, nunca como saldo.
3. **El WebSocket acelera; no es la verdad.** Al reconectar, la pantalla se
   reconcilia con el estado real (REST/on-chain) en lugar de confiar en el último
   mensaje. Un mensaje perdido no puede dejar un duelo "colgado" en pantalla.
4. **Listas virtualizadas.** El historial está diseñado para 10.000 filas: se
   renderizan ~20 visibles con `@tanstack/react-virtual` (ya en el proyecto). El
   coste del DOM no crece con el historial.
5. **Acciones idempotentes.** Depositar, retirar o entrar a la cola se bloquean al
   enviar y viajan con clave de idempotencia. Un doble clic o un reintento de red
   no puede convertirse en dos operaciones.
6. **Matchmaking honesto.** La espera que se muestra es la real (media y cola
   actuales), no una promesa. Si la cola está congestionada, se dice; si no hay
   métricas disponibles, se oculta la cifra en lugar de inventarla.
7. **Cero estados falsos.** Los contadores del ticker (en juego, escrow, resueltos)
   salen de métricas reales. Si aún no existen, el ticker no se renderiza. Un
   número inventado en una plataforma de dinero es deuda de confianza.
8. **Presupuesto de rendimiento.** Landing estática/ISR, fuentes con `next/font`
   y `display: swap`, animaciones solo de opacidad/transformación. El landing es
   el 90 % del tráfico anónimo; el producto no puede heredar su coste.
9. **PWA y offline.** El shell se cachea y la pantalla offline explica qué sigue
   vivo (el duelo y el saldo). Un corte de red no debe parecer una pérdida.
10. **Observabilidad de producto.** Cada flujo crítico (conectar → depositar →
    cola → duelo → cobrar) emite eventos de embudo y Web Vitals, sin PII. Sin eso,
    a escala no se puede saber qué se rompe.

**Lo que el rediseño asume del backend** (verificar antes de implementar):

- El `withdraw` es on-chain e independiente del worker (la copy lo afirma). Ya
  documentado en el modelo de amenazas.
- **El gas lo paga el jugador, y solo dos veces.** El modelo documentado
  (`docs/product/ECONOMY.md`, patrón de balance/escrow) es: el jugador firma
  `deposit` y `withdraw`; jugar no requiere transacción porque el operador envía
  `createDuel` y los fondos ya están en escrow. Por tanto la copy correcta es
  "2 firmas en total", no "sin gas". Depósito y retiro muestran la fila `Gas de
  red` en RON y el coste estimado.
- **El patrocinio existe, pero es una campaña opcional, no el estado por
  defecto.** `docs/product/RONIN.md` lo describe como configuración (gas
  vouchers de Ronin para `deposit()` y `withdraw()`, con grant y fallback a pago
  del usuario si la payer wallet baja de 0,02 RON). Si se activa, la UI puede
  cambiar la fila a `Patrocinado`; mientras no esté activo, mostrar
  "Patrocinado" afirma un hecho falso sobre dinero.
- **Coste de plataforma = infraestructura + gas del operador + fee de VRF**,
  cubierto por la comisión sobre el bote, nunca cobrado al jugador por jugar.
  Esa es la promesa que sí se puede defender en el landing.
- El valor `0,01 RON` de las maquetas es un **placeholder**: recalibrar con
  `eth_feeHistory` post-hardfork L2 antes de publicar cifras.
- **Estado objetivo (ADR-0022)**: el jugador paga gas y VRF desde su propia
  cuenta (el RON nunca entra al contrato) y juega con una session key. Cuando la
  implementación arranque, la copia del master pasa de «2 firmas en total» a
  «una autorización + tu RON», y el Duel Ticket muestra el coste de aleatoriedad
  del duelo. Se actualiza **una sola vez**, con el código, no antes.
- El histórico expone `tx`, `vrfRequestHash`, `blockNumber` y `fee`. El hash de
  VRF ya se emite on-chain (`DuelSeedRequested`), pero el subgraph todavía no lo
  indexa: es trabajo de indexado, no de contrato. Si falta un dato, la fila no
  debe mostrar un enlace vacío.
- El endpoint de exportación CSV del historial no existe hoy: queda como
  requisito de producto, no como funcionalidad asumida.

---

## 7. Mapa de rutas

| Frame | Ruta actual |
| --- | --- |
| 01 Arena / Lobby | `/(app)/lobby` |
| 02–03 Matchmaking | `/(matchmaking)/matchmaking` |
| 04–06 Duelo | `/(matchmaking)/duel` |
| 07–09 Billetera | `/(app)/wallet`, `/deposit`, `/withdraw` |
| 10 Historial | `/(app)/history` |
| 11 Juegos | `/(app)/games` |
| 12 Práctica | `/(app)/practica` |
| 13–16 Landing | `/` |
| 17–19 Móvil | mismas rutas, breakpoint `< 640` |

---

## 8. Handoff por pantalla

- **Arena/Lobby.** Tier rail con premio real por tarjeta; CTA único; panel de cola
  con espera media; panel de actividad real. Estados: sin saldo (CTA → depósito),
  cola vacía, cola congestionada (banner), reconexión.
- **Matchmaking.** Buscando: cancelar sin coste, tiempo restante, tamaño de cola.
  Encontrado: juego asignado por el servidor, bote ya en escrow, cuenta atrás.
- **Duelo.** Resolviendo: pasos verificables con tx/VRF/bloque; nunca prometer
  segundos exactos ("≈ 6 s"). Resultado: tiradas, recibo, comisión, revancha.
- **Billetera.** Tres saldos separados (disponible, en escrow, en retiro). Depósito
  y retiro con resumen de costes y destino; el error se explica en línea.
- **Historial.** Filtros, búsqueda por tx/rival, virtualización, exportación.
- **Juegos.** Dos familias explicadas; la cola única se justifica con datos.
- **Práctica.** Mismo motor, sin USDC, sin ranked; dificultad y rendimiento.
- **Landing.** Hero (propuesta de valor + ticket real), juegos, proceso, recibo
  verificable, economía transparente, escala, FAQ, cierre.
- **Móvil.** Barra inferior de 4 destinos, CTA fijo, tarjetas de tier en 2
  columnas, tablero a ancho completo.

---

## 9. Accesibilidad

- Contraste mínimo AA en todo texto (la tabla de `DS1` documenta cada ratio).
- Foco visible siempre; navegación completa por teclado; `aria-live` para saldo y
  resultado de duelo.
- Objetivos táctiles ≥ 44 × 44.
- Estado nunca solo por color.
- `prefers-reduced-motion` respetado.
- Tablas semánticas (`<table>`) y no divs; el historial se anuncia con encabezados.

---

## 10. Qué falta antes de producción

1. Revisar los tres supuestos del punto 6 con el equipo de backend.
2. Medir CLS/LCP con el rediseño en el landing y en el duelo (el presupuesto es
   CLS < 0,05 y LCP < 2,5 s en 4G).
3. Pruebas de estados: reconexión, VRF lento, depósito pendiente, retiro fallido.
4. Revisar copy legal con el texto real de Términos/Privacidad antes de publicar.
5. Exportar los frames a PNG para revisión del director (no commitear).
