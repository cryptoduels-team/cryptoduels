<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# El gas y el VRF los paga el jugador; la plataforma nunca aporta cripto

La plataforma deja de financiar gas de operador y fees de VRF. El jugador paga
sus transacciones y la aleatoriedad de cada duelo desde su propia cuenta, con
account abstraction para no firmar cada partida. El vault custodia solo USDC.

## Contexto

Hoy el camino de pago está invertido respecto al modelo de negocio. Tres
funciones privilegiadas gastan cripto de la plataforma:

| Función | Ubicación | Quién paga hoy |
| --- | --- | --- |
| `createDuel` (crea el duelo y pide el seed) | `contracts/contracts/CryptoDuelsVault.sol:241` | Operator: gas propio + `msg.value` del VRF |
| `requestDuelSeed` (seed de skill duels) | `contracts/contracts/CryptoDuelsVaultSkill.sol:227` | Operator: gas propio + `msg.value` del VRF |
| `resolveSkillDuel` / `resolveSkillDraw` | `contracts/contracts/CryptoDuelsVaultSkill.sol:178,202` | Operator: gas propio |

`docs/product/ECONOMY.md` cifraba el coste operacional en ~0,10 USD por duelo
(VRF + gas). A 2.000 duelos/día son **~200 USD/día (~6.000 USD/mes) pagados por
la plataforma**, con dos riesgos estructurales: exposición al precio de RON y un
modo de fallo silencioso — si la wallet del operator se queda sin RON, los duelos
dejan de resolverse y el jugador ve «esperando aleatoriedad» indefinidamente.

> **Errata (2026-10-20) — las cifras de arriba están mal; la decisión no cambia.**
> Se conservan porque son el registro de lo que se decidió, pero no deben citarse.
> Medido en cadena el 2026-10-20 (`estimateRequestRandomFee(500_000, 31 gwei)` y
> un recibo real de `createDuel`): el coste por duelo de azar es **0,2190 RON**
> (0,2043 de VRF + 0,0147 de gas de creación), es decir **$0,0127** con RON a
> $0,0579 — no $0,10. A 2.000 duelos/día son ~438 RON/día ≈ **$25/día ≈ $760/mes**,
> no $200/día. Los errores eran dos y se componían: el «0,02 RON» era solo gas del
> modelo pre-hardfork y omitía el service charge del VRF (fijo en $0,01, hoy
> 0,1702 RON); y el «$0,08» implicaba un RON a $4,00, precio que no existe desde
> 2024 (máximo histórico $4,45 el 25-mar-2024; máximo de los últimos 12 meses
> $0,3839). Detalle y desglose en `docs/product/ECONOMY.md` → «Coste marginal por
> duelo».
>
> Qué sobrevive de la magnitud: los riesgos estructurales siguen intactos y son
> los que sostienen la decisión. Qué cambia: a $0,0127/duelo el ahorro ya no es
> el argumento (es pequeño en dólares); **el argumento es que desaparecen el
> honeypot de RON, el modo de fallo silencioso y la creación de duelos en nombre
> de terceros**. También queda pendiente de implementación (checklist A20): el
> camino jugador-paga existe en el contrato (`CryptoDuelsVaultIntents.sol`) pero
> nada en `apps/` ni en `packages/` lo llama todavía; el worker usa `createDuel`,
> que es `onlyRole(OPERATOR_ROLE)` y paga el operator.

El modelo declarado por el director es el contrario: la plataforma pone la idea,
la mesa, los juegos y las reglas; **el jugador paga todo lo que consume**. No es
solo economía: cada wallet con cripto de la plataforma es un honeypot y una
superficie de ataque que desaparece si no existe.

## Decisión

1. **El RON nunca entra al vault.** El contrato custodia únicamente USDC. El
   jugador mantiene su RON en su propia cuenta y desde ahí paga gas y la fee de
   aleatoriedad. Descartada la custodia de un segundo activo: obligaría a un
   segundo libro mayor, a transferencias nativas dentro del vault y a un bote de
   RON atractivo para un atacante.
2. **Creación de duelo permissionless en dos fases.** `createDuelIntent` bloquea
   el escrow de quien crea el intent; `joinDuel` bloquea el del segundo jugador y
   **paga el VRF con su `msg.value`**. Ambas fases son atómicas: si el request de
   VRF falla, revierte también el escrow. La unión es una transacción propia, de
   modo que nadie puede alistar a otro jugador sin su consentimiento.
3. **`OPERATOR_ROLE` queda reducido a break-glass y administración**
   (`emergencyCancel`, upgrades). Deja de crear duelos y de pedir seeds.
4. **Account abstraction sin paymaster.** El jugador autoriza una *session key*
   con permisos acotados (tope por duelo, tope diario, tiers permitidos,
   caducidad y revocación) y la app firma los userOps con ella. El gas sale
   siempre de la cuenta del jugador. ERC-4337 es la base; EIP-7702 se adopta si
   está activo en Ronin mainnet, porque conserva la address y el saldo del
   jugador.
5. **Invariante permanente:** el vault nunca gasta de su propio saldo y no
   mantiene balance de RON. Cualquier función que necesite `msg.value` lo recibe
   del llamante en la misma transacción. Si alguien envía RON directamente al
   vault (transferencia simple o `selfdestruct`), ese saldo queda inerte: no se
   usa, no se reparte y no habilita ninguna ruta de pago.
6. **Resistencia al spam de intents.** Crear un intent es barato en Ronin L2, así
   que cada jugador tiene un máximo de intents abiertos simultáneos y todos
   caducan; el reaper libera el escrow. Sin ese tope, un atacante puede inundar
   la cola con su propio escrow y degradar el emparejamiento.
6. **La resolución de skill duels deja de ser del operator.** Se decide en
   ADR-0023; las dos opciones vivas son: reclamación permissionless con
   verificación on-chain del replay (preferida si el resolver lo soporta) o
   resultado firmado por ambos jugadores con plazo de escape y reembolso.

> Nota de implementación: los nombres `createDuelIntent` y `joinDuel` son
> provisionales; el contrato real puede requerir una sola entrada con firmas
> EIP-712. El ADR fija el comportamiento (consentimiento propio, escrow atómico,
> VRF a cargo del llamante), no los nombres.

## Consecuencias

- **Positiva**: desaparece el coste por duelo a cargo de la plataforma y con él
  el modo de fallo «nos quedamos sin RON». Se elimina una wallet caliente con
  cripto y se reduce la centralización: el operator ya no puede crear duelos a
  nombre de nadie.
- **Positiva**: el jugador ve el coste real de lo que consume (gas + VRF), lo que
  encaja con el resto del producto, donde ninguna cifra se estima sin marcarla.
- **Negativa**: el onboarding suma un paso (recargar RON además de USDC) y la
  session key pasa a ser superficie de ataque de primer orden: un XSS que la
  robe puede crear duelos dentro de sus límites hasta que se revoque.
- **Negativa**: se depende de un bundler. Sin él no se juega, así que hace falta
  un plan B de transacción directa y, idealmente, dos proveedores.
- **Compensación**: se cambia «cero fricción y coste nuestro» por «una firma por
  sesión y coste del jugador», que es el reparto que el modelo de negocio exige.

## Alternativas consideradas

- **Patrocinio de gas de Ronin como arquitectura**: Rechazada — es una campaña
  con grant y cupo (`docs/product/RONIN.md`), no una garantía de producto. Se
  mantiene como palanca comercial opcional para `deposit` y `withdraw`.
- **Relayer reembolsado desde el bote**: Rechazada — exige un flotante permanente
  y un sistema contable de reembolsos; un bug ahí se convierte en pérdida de la
  plataforma, que es exactamente el riesgo que se quiere eliminar.
- **Custodia de RON por jugador dentro del vault**: Rechazada — segundo activo,
  segundo libro mayor, reembolsos de un token nativo y honeypot.
- **Paymaster propio que cobre en USDC**: Opción futura — añade un contrato y una
  ruta de facturación; solo tiene sentido si la fricción de tener RON demuestra
  ser un problema de conversión medido.

## Criterios de aceptación (tests que deben existir antes de mainnet)

- Unitario (contracts): `createDuelIntent` bloquea escrow; `joinDuel` con
  `msg.value` insuficiente revierte sin dejar escrow huérfano; intent expirado se
  cancela y devuelve el escrow; doble join imposible.
- Invariante (fuzz): `address(vault).balance == 0` siempre — el vault nunca
  retiene RON; la suma de escrows iguala la de duelos activos.
- Unitario (web): política de session key — tope por duelo, tope diario,
  caducidad y revocación se aplican en cliente y en servidor.
- Integración (worker + Saigon): userOp que crea intent y userOp que se une,
  con VRF real; el recibo muestra el RON pagado por el jugador.
- E2E (Playwright, Saigon): jugador sin RON ve el estado «te falta RON», recarga,
  juega dos duelos con una sola autorización de sesión y revoca la sesión.
- Golden: recibo del duelo con desglose entrada + VRF + gas, sin cifras estimadas
  presentadas como confirmadas.

Ejecución: `pnpm --filter @cryptoduels/contracts test`,
`pnpm --filter @cryptoduels/worker test:integration`,
`pnpm --filter @cryptoduels/web test:e2e:integration:saigon`.

## Verificación hecha (spike del 2026-10-18, sin transacciones de valor)

| Incógnita | Resultado medido |
| --- | --- |
| EntryPoint desplegado en Ronin | **v0.6, v0.7 y v0.8 desplegados** en mainnet (2020) y Saigon (202601), en sus direcciones canónicas |
| Bundler disponible | El endpoint público de Pimlico para la chain 2020 responde `eth_supportedEntryPoints` con las tres versiones. Sirve para pruebas; producción necesita API key con SLA |
| EIP-7702 activo | **Descartado por ahora.** El nodo conoce el tipo `SetCodeTx` (Ronin lo implementó en su fork), pero rechaza la codificación final de la especificación: una tx tipo `0x04` construida con viem devuelve `rlp: too few elements for types.SetCodeTx` en mainnet y Saigon. Las herramientas estándar no producen SetCode válidos contra Ronin hoy |
| Alternativa nativa de Ronin | El fork incluye un tipo `SponsoredTx` propio. No se adopta: el modelo de ADR-0022 es que paga el jugador |

**Conclusión**: se implementa ERC-4337 con smart account (dirección propia,
distinta de la EOA) sobre EntryPoint v0.8. EIP-7702 queda como mejora futura si
Ronin alinea la codificación con la especificación final.
