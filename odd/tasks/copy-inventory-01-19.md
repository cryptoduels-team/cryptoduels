# Inventario de copia pendiente (frame por frame)

## Frame 10 — 10 — Duel History (10 de 25 faltan)

- sin-nombre
- GANASTE
- Ajedrez
- takeshi.ron
- PERDISTE
- Cara o Cruz
- Piedra, Papel o Tijera
- REEMBOLSADO
- Mayor o Menor
- kaito.ron

## Frame 11 — 11 — Games (15 de 21 faltan)

- Azar verificable. Habilidad real.
- Los juegos de azar comparten cola; los de habilidad tienen la suya. Siempre contra otra persona, nunca contra la casa.
- SIN VENTAJA DE CASA
- Cola única · el servidor asigna el juego al emparejar
- Cara o Cruz
- Dos tiradas distintas. La más alta se lleva el bote.
- Mayor o Menor
- Piedra, Papel o Tijera
- Cola por juego · el resultado lo decide el tablero
- Chess.js valida cada movimiento; el worker firma el resultado. Anti-cheat activo.
- Netcode autoritativo en el worker. Próximamente en la arena.
- Cuatro juegos en la misma cola emparejan mucho más rápido. Con decenas de miles de jugadores, la espera deja de ser un problema de azar y pasa a ser de ingeniería.
- Cada resultado queda firmado on-chain.
- El servidor acelera la partida; el contrato decide y paga. Puedes comprobarlo sin nosotros.
- Ninguna

## Frame 12 — 12 — Practice (14 de 22 faltan)

- PRÁCTICA · SIN USDC
- NO CUENTA PARA RANKED
- Tablero de práctica · sin reloj
- Blancas juegan
- Configura tu práctica
- DIFICULTAD DEL BOT
- Difícil
- RENDIMIENTO CONTRA ESTE BOT
- Partidas
- Ganadas
- Racha actual
- Empezar práctica
- Sin bote, sin comisión, sin historial. El bot no recibe asistencia externa.
- Sin USDC en juego

## Frame 13 — 13 — Landing: Hero (7 de 22 faltan)

- kaito.ron
- sin-nombre
- BOTE EN ESCROW
- EL GANADOR RECIBE
- RECIBO ON-CHAIN
- Ver en el explorador ↗
- Semilla VRF

## Frame 14 — 14 — Landing: Juegos y proceso (15 de 23 faltan)

- SIN VENTAJA DE CASA  ·  COLAS SEPARADAS POR FAMILIA
- Dos tiradas distintas. La más alta gana el bote.
- Mayor o Menor
- El tablero decide. Anti-cheat y validación por el worker.
- Netcode autoritativo. Próximamente en la arena.
- De tu wallet al bote, en cuatro pasos.
- Cada paso deja una transacción. Nada ocurre "detrás del telón".
- Ronin Wallet o Waypoint. Firmas un mensaje; no cedes tus llaves.
- El saldo entra al vault. Retiras cuando quieras, sin permiso.
- Entra a la cola
- Eliges tier. El matchmaking empareja por FIFO en milisegundos.
- Cobra el bote
- El VRF resuelve, el contrato paga. El recibo queda en tu historial.
- LO QUE VE EL JUGADOR, NO LO QUE PROMETEMOS
- Ver el contrato

## Frame 15 — 15 — Landing: Transparencia (16 de 26 faltan)

- El bote se bloquea antes de empezar: no puede desaparecer a mitad de partida.
- La semilla la firma el VRF; ni nosotros ni el rival podemos elegirla.
- El pago lo ejecuta el contrato. Si el backend cae, tu saldo sigue ahí.
- Leer el contrato verificado
- SOLICITUD VRF
- PAGO AL GANADOR
- Comprobar en el explorador de Ronin
- Cuotas claras, premios exactos.
- La comisión se calcula sobre el bote, nunca sobre tu depósito.
- Preparado para la avalancha.
- Colas en memoria, coordinadas por Redis
- Miles de jugadores esperando a la vez no significa esperar más: el emparejamiento es una operación de milisegundos, no una consulta a base de datos.
- Un solo dueño por duelo
- El worker autoritativo evita dobles liquidaciones. Si dos procesos discrepan, ninguno paga: se verifican contra el contrato.
- Liquidación idempotente
- Si el VRF tarda o un callback se pierde, el sistema reintenta con la misma clave. El dinero se mueve una sola vez.

## Frame 16 — 16 — Landing: FAQ y cierre (19 de 28 faltan)

- Lo que preguntarías antes de poner dinero.
- Si falta algo, escríbenos: las respuestas también están en la documentación pública.
- Ir a soporte
- ¿La plataforma puede quedarse con mi dinero?
- No. El USDC vive en el contrato; el backend solo ejecuta. Puedes retirar con la función withdraw aunque nuestros servidores estén caídos.
- ¿Cómo sé que el resultado no está manipulado?
- ¿Qué pasa si mi rival se desconecta?
- ¿Cuánto tarda un duelo?
- ¿Necesito RON para jugar?
- La arena está abierta.
- PRODUCTO
- Historial
- RECURSOS
- Transparencia
- Estado del sistema
- Cookies
- Accesibilidad
- Hecho en Ronin
- Discord

## Frame 17 — 17 — Mobile: Lobby (2 de 8 faltan)

- Un rival real y un resultado que puedes verificar.
- Sin cargos hasta que haya rival.

## Frame 18 — 18 — Mobile: Duelo en vivo (6 de 13 faltan)

- Resolviendo.
- El contrato espera la semilla del VRF. Tú no tienes que hacer nada.
- sin-nombre
- Aleatoriedad solicitada · VRF
- Puedes cerrar la pestaña: el duelo sigue en el contrato. Al volver, el resultado estará ahí.
- Ver el duelo on-chain

## Frame 19 — 19 — Mobile: Billetera (8 de 18 faltan)

- BILLETERA · RONIN
- SALDO TOTAL
- VERIFICADO
- EN JUEGO
- Movimientos
- Duelo ganado
- Duelo perdido
- El saldo vive en el contrato. Retira aunque el backend esté caído.

## Frame 01 — 01 — Arena / Lobby (1 de 18 faltan)

- Ajedrez

## Frame 02 — 02 — Matchmaking: Searching (3 de 13 faltan)

- Volver a la arena
- kaito.ron
- Cambiar de tier

## Frame 03 — 03 — Matchmaking: Match Found (4 de 11 faltan)

- kaito.ron
- sin-nombre
- Entrar al duelo
- Ver el duelo on-chain

## Frame 04 — 04 — Duel: Resolving (5 de 14 faltan)

- sin-nombre
- RESOLUCIÓN ON-CHAIN
- Esperando la aleatoriedad.
- Ronin VRF firma la semilla. Cuando el callback confirma, el contrato calcula las dos tiradas y paga al ganador.
- SEMILLA VRF · PENDIENTE DE CALLBACK

## Frame 05 — 05 — Duel: Win (3 de 13 faltan)

- tu tirada
- su tirada
- SOLICITUD VRF

## Frame 06 — 06 — Duel: Lose (4 de 13 faltan)

- tu tirada
- su tirada
- SOLICITUD VRF
- Ver el duelo

## Frame 07 — 07 — Wallet: Overview (14 de 22 faltan)

- BILLETERA · RONIN
- Tu saldo, sin letra pequeña.
- El saldo vive en el contrato. El backend solo lo muestra.
- SALDO TOTAL
- VERIFICADO ON-CHAIN
- EN JUEGO (ESCROW)
- EN RETIRO
- Ganadas
- Win rate
- Volumen
- Comisiones
- Movimientos
- Depósitos
- USDC · Ronin

## Frame 08 — 08 — Wallet: Deposit (12 de 19 faltan)

- BILLETERA / DEPÓSITO
- El saldo se acredita en el vault de Ronin, no en una base de datos.
- Acreditado
- RECIBIRÁS
- Red Ronin  ·  USDC
- Se abrirá tu wallet para firmar. El gas de esta firma lo pagas tú.
- Comisión de plataforma
- Saldo actual
- TOTAL A PAGAR
- Vault de CryptoDuels
- Retira cuando quieras: la función withdraw del contrato es independiente del backend.
- Gas de red en Ronin

## Frame 09 — 09 — Wallet: Withdraw (12 de 19 faltan)

- BILLETERA / RETIRO
- Solo sale lo disponible. Lo que está en un duelo sigue bloqueado.
- RECIBIRÁS EN TU WALLET
- Red Ronin  ·  USDC
- Firmas desde tu wallet. El backend no puede mover tu saldo.
- Comisión de retiro
- Disponible tras retirar
- TOTAL A RECIBIR
- ORIGEN
- Tu wallet conectada
- El retiro se confirma en Ronin en unos segundos. Puedes comprobarlo en el explorador.
- Gas de red en Ronin

Total: 170 cadenas ausentes.
