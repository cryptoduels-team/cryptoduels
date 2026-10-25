# CryptoDuels — Visión y alcance

> **Status: normative** · Versión **1.0** · Aprobado 2026-10-25 · Owner: director de producto
>
> Este documento responde **qué es el producto y qué no es**. No describe arquitectura ni
> implementación. Si algo de aquí choca con otro documento, este gana y el otro se corrige.
>
> Cambiar este documento exige un ADR nuevo y un bump de versión. No se edita el pasado.

---

## 1. Problema

Jugar por dinero con un desconocido en web3 hoy exige confiar en alguien: el operador de la
plataforma, un contrato sin auditar, o un backend que decide el resultado. El jugador no puede
comprobar tres cosas básicas:

1. Que el rival existía y no era un bot de la casa.
2. Que el resultado no lo eligió quien paga.
3. Que su dinero estaba ahí y puede salir cuando quiera.

Los juegos PvP con apuesta de las plataformas tradicionales resuelven la confianza con licencias
y con ser la casa. CryptoDuels no quiere ser la casa.

## 2. Audiencia

**Primaria — el jugador competitivo de Ronin.** Ya tiene wallet, ya tiene USDC en la red, juega
partidas cortas y quiere que la apuesta sea contra otra persona, no contra el sistema.

**Secundaria — el jugador de habilidad.** Le interesan ajedrez y Pong; quiere que la partida se
decida por lo que hace, no por un dado, y que el resultado quede registrado.

**No es audiencia:** quien busca casino (ruleta, slots, blackjack), quien no tiene wallet, quien
espera una casa que garantice pagos. Ver §5.

## 3. Propuesta de valor

> **Dos jugadores, la misma entrada, un ganador. Verificable on-chain.**

Lo que hace que eso sea creíble y no marketing:

- **Custodia comprobable.** El USDC vive en un contrato, no en la base de datos de nadie. Retirar
  no depende del backend.
- **Resultado no manipulable por quien paga.** En juegos de azar el resultado lo produce un oráculo
  de aleatoriedad y lo calcula el contrato. El backend solo notifica.
- **El rival es real.** Emparejamiento entre jugadores, no contra la casa. No hay contraparte
  institucional que gane cuando el jugador pierde.
- **La comisión se ve.** Entrada, premio y comisión son cifras explícitas antes de jugar, y cada
  movimiento de dinero enlaza a su transacción.

## 4. Modelo de negocio en una frase

La plataforma **cobra una comisión sobre el bote del duelo** y **no participa en el resultado**:
no apuesta, no cubre pérdidas, no paga premios de su bolsillo.

## 5. No-objetivos

Estos no son "para después": son **exclusiones de diseño**. Añadirlos exige reescribir este
documento, no una tarea en el backlog.

| No-objetivo | Por qué |
|---|---|
| Ser la casa (aceptar apuestas contra la plataforma) | Cambia el modelo de riesgo, la regulación y la propuesta de valor |
| Juegos de casino: ruleta, blackjack, slots, crash | Convierte el producto en lo que dice no ser |
| Custodia de claves del jugador | La plataforma nunca debe poder firmar por el usuario |
| Que la plataforma aporte cripto en cualquier flujo de mainnet | Es un honeypot de tesorería y un modo de fallo silencioso (ADR-0022) |
| Torneos, ligas y brackets | Requieren reglas propias de emparejamiento y premios; no son el MVP |
| Token propio | Sin utilidad definida; se decide en otro documento si alguna vez existe |
| Apuestas de terceros / espectadores | Multiplica la superficie regulatoria |
| KYC y custodia fiat | Fuera de alcance mientras no haya obligación legal aplicable |

## 6. Principios de producto

Invariantes de experiencia. Si una feature los rompe, la feature está mal.

1. **El dinero se prueba, no se afirma.** Todo estado financiero enlaza a su transacción on-chain.
2. **El resultado no se anuncia antes de estar confirmado on-chain.** La notificación por WebSocket
   es una optimización de latencia, nunca la fuente de verdad.
3. **Retirar siempre es posible.** Ni una pausa, ni un incidente, ni un backend caído pueden
   bloquear el retiro.
4. **Una cifra manda por pantalla.** Bote, saldo y temporizador no se estiman.
5. **La comisión es explícita antes de comprometer dinero.** Sin letra pequeña ni cargo sorpresa.
6. **El jugador sabe si juega contra una persona o contra un bot.** El modo práctica es visible y
   no mueve dinero.
7. **Ningún flujo depende de que la plataforma aporte cripto** (ADR-0022).
8. **Los juegos de azar se resuelven on-chain; los de habilidad, con registro auditable.** Mover
   al backend un cálculo que puede ser on-chain es un anti-patrón prohibido.

## 7. Métricas de éxito

Definiciones normativas. Las metas numéricas se fijan en cada fase y **no** se inventan aquí.

| Métrica | Definición | Meta |
|---|---|---|
| Duelos completados | Duelos que llegan a `RESOLVED` sobre duelos creados | `[PENDIENTE]` |
| Tiempo de emparejamiento (p95) | Desde `joinQueue` hasta `match:found`, por tier | `[PENDIENTE]` |
| Duelos expirados | Duelos que llegan a `EXPIRED` sobre creados | `[PENDIENTE]` — es la métrica de salud del oráculo |
| Retiro exitoso | `withdraw` confirmado on-chain / solicitado | `[PENDIENTE]` |
| Retención D7 | Jugadores que vuelven a jugar dentro de 7 días | `[PENDIENTE]` |
| Coste por duelo | Gas + VRF por duelo completado, medido en RON y en USD | `[PENDIENTE]` — debe ser ≤ comisión media |

## 8. Criterios de lanzamiento

### MVP en testnet (Saigon)

- Un duelo de cada juego activo completado de punta a punta, con dos wallets reales.
- Retiro funcionando con el worker apagado.
- Expiración y reembolso ejecutados por una cuenta ajena al worker.
- Cero hallazgos high/critical abiertos en el análisis estático de los contratos de fondos.

### Mainnet

Todo lo anterior, más:

- **ADR-0022 cerrado**: el jugador paga gas y VRF con cuenta abstractada; la plataforma no aporta
  cripto en ningún flujo (decisión del director, 2026-10-25).
- Auditoría externa de los contratos de fondos completada.
- Owner en multisig, no en EOA.
- Términos, privacidad y jurisdicción publicados.
- Los ítems marcados como blocker en `PRE-MAINNET-CHECKLIST.md` cerrados.
- **Despliegue del MVP**: una instancia de worker, con límites medidos y publicados. El diseño de
  escalado horizontal existe y está documentado; no se despliega hasta que la carga lo exija.

## 9. Escala

Requisito de **diseño**, no de despliegue inicial:

- El sistema debe estar **diseñado** para decenas de miles de jugadores activos diarios y miles de
  concurrentes en pico.
- El **MVP se despliega en una sola instancia** de worker, con límites medidos (conexiones,
  partidas concurrentes, colas) y un plan escrito de escalado horizontal.
- Toda decisión que haga imposible ese escalado sin reescribir el núcleo es un defecto de diseño,
  no una optimización futura.
- Las decisiones de capacidad, presupuesto por componente y plan de escalado viven en un documento
  propio `[PENDIENTE: CAPACITY.md]` y no en este.

## 10. Qué NO decide este documento

- Arquitectura técnica, stack y versiones → `STACK.md`, `ARCHITECTURE.md`.
- Números de economía (tiers, comisiones, reparto) → `ECONOMY.md`.
- Reglas de cada juego → `GAMES.md`.
- Invariantes de seguridad y modelo de confianza → `SECURITY.md`.
- Estado de implementación y roadmap → `PHASES.md`, `PRE-MAINNET-CHECKLIST.md`.
- Qué está implementado hoy → el código, no la documentación.
