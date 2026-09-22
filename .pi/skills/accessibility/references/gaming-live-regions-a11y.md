# Gaming Live Regions & A11y Patterns — CryptoDuels

## Robust — Live regions para estado del juego (SC 4.1.3 Status Messages, AA)

Los mensajes de estado de duelo/matchmaking/VRF/transacciones caen bajo WCAG 2.2 SC 4.1.3: deben
poder determinarse programáticamente vía `role` o propiedades para que el AT los anuncie sin recibir
foco. El failure de referencia es **F103** — "Failure of Success Criterion 4.1.3 due to providing
status messages that cannot be programmatically determined through role or properties".
Fuente: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html

| Contexto | `aria-live` | Por qué |
|----------|-------------|---------|
| Matchmaking "Buscando oponente..." | `polite` | No urgente |
| Countdown "3... 2... 1..." | `assertive` | Time-critical |
| Resultado duelo VRF | `polite` | Importante, no interrumpe |
| Estado transacción (depositando) | `polite` | Proceso background |
| Error "Fondos insuficientes" | `assertive` | Atención inmediata |
| VRF "Duelo en proceso..." | `polite` | Estado transitorio |

### `aria-atomic` en live regions (buena práctica, no requisito)

Declaradlo explícito en todos los live regions para announcement predecible.
- `aria-atomic="true"` = leer todo el contenido al cambiar
- `false` = solo texto nuevo

La claim de que ARIA 1.3 elimina el default no aparece en el Working Draft — corregido en v2.5.
El propio Understanding de SC 4.1.3 recomienda `aria-atomic` para modificaciones parciales de
texto de estado: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html

### Gotcha live region timing

User agents pueden ignorar cambios en live regions trigger por usuario (ej: cambio de estado tras
interaccion con el elemento mismo). Si el status cambia como resultado de un click/drag del jugador,
puede que no se anuncie.

**Solution**: en live region result-trigger-interaccion, anadir delay minimo (~50ms) o usar
`role="alert"` en lugar de `role="status"` para forzar announcement.
Source: https://w3c.github.io/aria/#1939

```tsx
<div role="status" aria-live="polite" aria-atomic="true">
  {status === 'searching' && 'Buscando oponente...'}
  {status === 'found' && 'Oponente encontrado. Preparando duelo...'}
  {status === 'ready' && 'Duelo listo. Comienza en 3 segundos.'}
</div>
```

---

## Gaming-specific a11y patterns

1. **Nunca auto-dismiss resultados** — mantener pantalla win/loss hasta que el usuario actúe
2. **Alternativas de texto para todos los outcomes visuales** — resultado coin, número dados, carta
3. **Anunciar transiciones de estado** — "Tu turno", "Esperando al oponente", "Duelo resuelto"
4. **Sin time pressure en acciones non-gameplay** — firma wallet, confirmación depósito
5. **Sound effects → equivalentes visuales** — icono flash, text label, o haptic
6. **Chess board**: `role="application"` + `aria-label="Tablero de ajedrez"` + `role="status"` para movimientos
7. **Game animations**: todo animado tiene `prefers-reduced-motion` fallback — nunca animar sin alternativa

---

## Screen reader / OS test matrix (2026)

| Platform | AT | Browser | Focus areas |
|----------|----|---------|-------------|
| Windows | NVDA 2025.x | Firefox | SPA focus management, duel result, deposit/withdraw forms |
| Windows | JAWS 2025 | Chrome/Edge | Forms mode en deposit input |
| iOS 26 | VoiceOver | Safari (único) | Touch gestures, Liquid Glass contrast, Accessibility Reader |
| macOS Tahoe | VoiceOver | Safari | Rotor navigation lobby → duel → wallet |
| Android | TalkBack | Chrome | Touch targets ≥ 44px, swipe matchmaking |

**NVDA 2025**: mejoró detección de foco en SPA — NO añadir `aria-live` redundante en el mismo
nodo donde ya hay `useEffect` focus move → NVDA hace doble anuncio.

**iOS 26 Liquid Glass**: UI translúcida de Apple tiene regresiones de contraste para baja visión.
Los tokens `bg-background-subtle` DEBEN mantener ≥ 4.5:1 incluso detrás de superficies translúcidas.
Para resultados de juego y confirmaciones de wallet, usar fondos sólidos explícitos.