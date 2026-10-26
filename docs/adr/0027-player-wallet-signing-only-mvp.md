# Las wallets del jugador: firma propia en el MVP, keyless después

Waypoint está retirado y su reemplazo (Stash/Privy) no lo cubre `tanto-widget`. El MVP usa solo
wallets de firma propia; el acceso keyless se pospone y, cuando vuelva, será con Privy directo.

**Estado**: Aceptado
**Fecha**: 2026-10-25
**Supersede**: ningún ADR anterior. Esta es la primera decisión formal sobre el stack de wallet.
**Afecta a**: `docs/product/RONIN.md` §Wallet, `docs/product/STACK.md` §Frontend,
`docs/product/PHASES.md` §Fase 1 (testnet completo), `.pi/skills/ronin-waypoint-integration/`.

## Contexto

CryptoDuels tiene tres piezas distintas que la documentación venía tratando como una sola:

| Pieza | Qué es |
|---|---|
| **Waypoint / Stash** | La wallet del jugador: dónde vive su dinero. Login social, sin frase semilla |
| **`@sky-mavis/tanto-widget`** | El modal de conexión: la ventana donde el jugador elige wallet |
| **Ronin Wallet** | La wallet clásica, con frase semilla y extensión de navegador |

Waypoint y Ronin Wallet son **dos carteras distintas**: una misma persona obtiene **direcciones
diferentes** según entre por una u otra, con balances separados.

Los hechos verificados el 2026-10-25, en este orden:

1. **Waypoint fue reemplazado por Ronin Stash**, que "utiliza Privy para la integración de wallet".
   La [documentación oficial](https://docs.skymavis.com/mavis/ronin-waypoint/overview) dice
   literalmente: *"Ronin Waypoint is now Ronin Stash, which utilizes Privy for wallet integration.
   To integrate Ronin Stash, refer to the Privy documentation."* Para integrar Stash, Ronin ya **no**
   remite a `tanto-widget`: remite a Privy.
2. **El plazo de migración venció el 16 de octubre de 2026** (prórroga anunciada el 2026-10-02;
   antes había sido el 30 de septiembre). La skill del repo
   `.pi/skills/ronin-waypoint-integration/SKILL.md` documentaba el 30-sep: está desactualizada por
   dieciséis días.
3. **`tanto-wagmi` está deprecado en NPM** ("Package no longer supported by Sky Mavis").
   `tanto-widget` ^0.0.5 sigue en el repo y **no** integra Stash/Privy.
4. **El worker valida JWT de Waypoint legacy** (`apps/worker/src/auth/waypoint.ts`, JWKS RSA).
   Ese backend está apagado.

La consecuencia que obliga a decidir no es técnica, es de dinero: un jugador que entró con Waypoint
y no migró **conserva su USDC on-chain** —el vault no pierde nada— pero **ha perdido la capacidad de
firmar** el `withdraw`. La plataforma queda con un saldo que su dueño no puede retirar.

## Decisión

1. **El MVP soporta únicamente wallets de firma propia**: Ronin Wallet por proveedor inyectado
   (EIP-6963) y WalletConnect/Reown para móvil. Sin keyless en el camino crítico.
2. **Waypoint se declara retirado** en `RONIN.md`, `STACK.md` y `PHASES.md`, con la fecha correcta
   (2026-10-16) y la advertencia de que `auth/waypoint.ts` valida contra un backend apagado.
3. **El acceso keyless se pospone a post-MVP**, y cuando se implemente será **con Privy
   directamente**, no con `tanto-widget`, que no cubre Stash.
4. **`tanto-widget` sale del camino crítico.** Puede seguir como dependencia mientras aporte el
   modal de conexión a Ronin Wallet, pero ninguna ruta de autenticación ni de firma puede depender
   de su soporte de keyless.

## Consecuencias

- **Positiva**: el camino crítico del dinero deja de depender de un SDK cuyo backend ya no existe.
  Se elimina una dependencia propietaria que cambió de dueño, de tecnología y de direcciones en seis
  meses. Menos superficie para mainnet.
- **Positiva**: WalletConnect/Reown y EIP-6963 son estándares del ecosistema. No hay proveedor que
  pueda apagar la puerta de entrada.
- **Negativa**: se pierde el onboarding de usuarios sin crypto previo (login con email/Google/Apple).
  Esa conversión pasa a ser una feature posterior, no una capacidad del lanzamiento.
- **Negativa**: los usuarios que ya tengan una dirección Waypoint necesitan migrar por su cuenta
  antes de poder retirar. Requiere comunicación y, si el saldo es relevante, soporte manual.
- **Compensación**: se sacrifica conversión de usuarios nuevos en el lanzamiento para no apostar el
  camino del dinero a una pieza muerta.

## Alternativas consideradas

- **Seguir con `tanto-widget` + Waypoint legacy**: rechazada — el backend está apagado y el SDK no
  integra el reemplazo. Construir sobre una pieza muerta.
- **Integrar Privy en el MVP**: rechazada por ahora — añade un tercero que custodia parte de la clave,
  un coste operativo y un lead-time (el acceso a *Global Wallets* en Privy es una feature gated que
  requiere aprobación). Se pospone a post-MVP, cuando el keyless resuelva un cuello de botella real.
- **Solo Ronin Wallet, sin WalletConnect**: rechazada — deja fuera a todo el tráfico móvil, que es
  mayoritario en gaming.
- **Privy directo como opción futura**: elegida para post-MVP — es el proveedor real detrás de Stash,
  con SDK propio y sin la capa intermedia que hoy está rota.

## Lo que este ADR no decide

- Si CryptoDuels llegará a ofrecer custodia de claves (no, ver `VISION.md` §6: es un no-objetivo).
- El plan concreto de migración de usuarios existentes con saldo en una dirección Waypoint: queda
  como deuda operativa, con runbook pendiente.
- Si se adopta Gas Sponsoring: es una palanca comercial independiente (`ECONOMY.md`).
