# Memo: clasificación skill-vs-gambling de los juegos de CryptoDuels
> **Clase: F (ficha técnica)** · Versión **1.0** — memo de decisión pre-decisión para el director. Investigación de fuentes
> públicas (SEC 10-K FY25 de Skillz, políticas de CoinPoker y ClubWPT,
> extraídas 2026-11-22 — ver `odd/rea-intelligence/duel-payments/
> cashier-ux-and-regulatory.md` para la evidencia citada). **No es asesoría
> legal.** La decisión final es del director; antes de mainnet con jugadores
> de jurisdicciones estrictas, corresponde validación con asesoría legal real.

## La pregunta

CryptoDuels se posiciona como plataforma de ** duelos de habilidad** P2P. Pero
no todos nuestros juegos son habilidad. La distinción no es cosmética: define
si somos una plataforma de skill-gaming (operable sin licencia en muchos
estados bajo la interpretación de Skillz) o un producto de azar (licencia de
gaming, bloqueos jurisdiccionales, KYC obligatorio en más sitios).

## La clasificación honesta, juego por juego

| Juego | Tipo real | Base |
|---|---|---|
| Chess | **Skill** puro | El paradigma del juego de habilidad; Skillz litiga sobre esta clasificación |
| CoinFlip | **Chance** puro | VRF decide; cero input de habilidad del jugador |
| Dice | **Chance** puro | Ídem |
| HigherLower | **Chance** (marginal skill en decisión de seguir/parar, pero el resultado descansa en la carta VRF) | El elemento de decisión existe pero no es predominante |

El test legal estándar en EE.UU. (el que Skillz cita en su 10-K) es el
**predominant factor test**: si el azar predomina sobre la habilidad en la
determinación del ganador, es gambling. CoinFlip/Dice no pasan ese test por
ninguna lectura razonable. Chess lo pasa holgadamente.

## Qué hace el incumbente (Skillz, verificado en su 10-K y páginas legales)

- Opera **sin licencia** amparado en "nuestra interpretación de las leyes
  estatales de skill-gaming" — un riesgo legal asumido y declarado como factor
  de riesgo en el 10-K.
- **Geofencing GPS + confirmación de jurisdicción en cada login**; bloquea
  AR/CT/DE/LA/SD enteros y ME/IN/NJ para juegos específicos.
- Age-gating 18+, W-9/1099 sobre premios.
- Solo ofrece juegos que ellos clasifican como skill (y han patentado tests
  de skill para sostenerlo).

## Nuestra posición estructural (mejor y peor a la vez)

**Mejor**: escrow no-custodial (el vault nunca custodia balances
retirables del jugador — el dinero solo se bloquea por duelo activo). Esto
elimina el riesgo de money-transmission y la custodia de fondos de terceros
que los operadores tradicionales cargan. Ninguno de los dos operadores
estudiados tiene esto.

**Peor / sin probar**:
1. **CoinFlip/Dice/HigherLower son azar** — el 40-60% de nuestro catálogo
   actual no pasaría el test de skill. Un regulador de jurisdicción estricta
   clasificaría esos duelos como apuestas.
2. **Sin geofencing ni age-gating** — hoy cualquiera con wallet juega.
3. **feeBps del vault (rake sobre stakes P2P)** — cobrar comisión por
   organizar duelos de azar es, en muchas jurisdicciones, exactamente la
   definición de operar una casa de apuestas. Sobre duelos de skill (chess)
   el precedente de Skillz/rake de plataformas lo cubre; sobre azar, no.

## Opciones para el director (con coste)

**A. Separar por producto**: lobby/marketing/mainnet solo chess (skill
verdadero); los juegos de azar quedan en testnet o se retiran de mainnet.
Coste: catálogo más pequeño al lanzamiento. Beneficio: posición legal limpia
y defendible con el precedente Skillz.

**B. Lanzar todo, tratar el conjunto como gaming regulado**: licencias,
geofencing, KYC. Coste: meses y capital que un proyecto pre-ingresos no
tiene. No recomendado ahora.

**C. Lanzar todo sin cambios**: la posición de "mover rápido". Coste: riesgo
legal acumulándose silenciosamente; un solo cease-and-desist en una
jurisdicción grande contamina la percepción del producto entero. No
recomendado.

**Recomendación del arnés**: **A**, con fecha de decisión **antes de
cualquier actividad de mainnet** (el checklist pre-mainnet ya bloquea
mainnet; este memo añade la razón regulatoria a esa puerta). El nicho de
duelos P2P de ajedrez con escrow no-custodial está vacío (verificado en el
estudio de octubre — ninguna plataforma de duelo 1v1 en Ronin); los juegos de
azar compiten contra casinos con más liquidez y licencias.

## Preguntas abiertas para asesoría legal real (cuando toque)

1. ¿El operador del vault + keeper (nosotros) cuenta como "operador de
   apuestas" cuando el duelo es de azar, pese al escrow no-custodial?
2. ¿La jurisdicción objetivo principal del lanzamiento (a definir) aplica el
   predominant factor test u otro (material element test de la UIGWA,
   estándares UE)?
3. ¿Publicar la verificación VRF on-chain mitiga o agrava la clasificación
   de azar?
