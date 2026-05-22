# Edge Cases — Commit-Reveal Games

## Salt Recovery

Si el jugador borra el localStorage o cambia de dispositivo entre commit y reveal, NO puede revelar.
El oponente gana por timeout. Este es un riesgo inherente del commit-reveal.

**Mitigaciones UX:**
1. **Warning pre-commit**: "Tu elección secreta se almacenará localmente. No borres los datos del navegador hasta que el duelo termine (~5 minutos)."
2. **Salt backup**: Botón "Copiar clave de recuperación" tras el commit. `base64(JSON.stringify({ salt, choice, duelId }))`.
3. **Import flow**: Si falta el salt en localStorage, mostrar "Importar clave de recuperación" antes del countdown.
4. **sessionStorage backup**: Persistir también en sessionStorage como red de seguridad secundaria (sobrevive recarga, no cierre de pestaña).

**Anti-patrón:** Mostrar "Perdiste por timeout" sin explicar qué pasó ni por qué.

**Realidad on-chain:** No existe mecanismo de recuperación de salt a nivel de contrato. Si el salt se pierde, el timeout claim es el resultado correcto. Las mitigaciones anteriores son solo UX.

---

## Single-Commit Timeout (Fase Commit)

Si el jugador A commitea pero el jugador B nunca lo hace, A queda bloqueado indefinidamente en `waiting-opponent`.

**Solución requerida:** Timeout de la fase commit via `claimCommitTimeout` (ver `contract-template.md`).

- `COMMIT_DEADLINE_BLOCKS = 150` (~5 minutos a 2s/bloque en Ronin)
- Ambos jugadores reciben reembolso del entry fee (nadie jugó)
- El timeout es reclamable on-chain por el propio jugador — no depender del backend

**Frontend:** Mostrar countdown "Esperando a que el oponente elija... (4:32 restantes)" con botón "Cancelar y recuperar fondos" activo tras `COMMIT_DEADLINE_BLOCKS`.

**Anti-patrón:** Dejar que el backend detecte el abandono de commits. El timeout DEBE ser ejecutable on-chain por el jugador.

---

## Gas del Segundo Revealer

El segundo jugador en revelar paga el gas de la resolución (llamada a `_resolve` + `vault.resolveDuel`).
Este costo es impredecible y puede causar UX negativa.

**Opciones:**
- Documentar en UX: "La transacción final puede costar más gas."
- Cuando Ronin migre a Prague (EIP-7702 activado): el operador podrá pagar el gas del reveal en nombre del jugador mediante delegated transactions. A mayo 2026 Ronin está en Cancun — EIP-7702 no disponible todavía.

---

## Metadata Leakage (Byte-Size Analysis)

Un observador podría inferir la elección por el tamaño o timing de la transacción.

Para duelos P2P low-stake: **aceptable**. Los 3 valores de RPS producen transacciones del mismo tamaño con `encodePacked` y tipos fijos. No se requiere padding adicional.
