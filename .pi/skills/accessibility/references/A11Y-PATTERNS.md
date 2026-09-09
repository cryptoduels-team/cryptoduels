# Accessibility Code Patterns

Practical, copy-paste-ready patterns for common accessibility requirements in CryptoDuels.
Each pattern is self-contained and linked from the main [SKILL.md](../SKILL.md).

---

## Phosphor Icons

Reglas para `@phosphor-icons/react` (Light) en CryptoDuels:

```tsx
import { Wallet, Trophy, Sword } from '@phosphor-icons/react'

{/* 1. Icono funcional (único contenido del botón) — aria-label en el <button> */}
<button aria-label="Conectar wallet">
  <Wallet size={24} aria-hidden="true" weight="light" />
</button>

{/* 2. Icono decorativo junto a texto — aria-hidden en el icono */}
<button>
  <Wallet size={20} aria-hidden="true" weight="light" />
  <span>Depositar</span>
</button>

{/* 3. Patrón alternativo: sr-only text */}
<button>
  <Sword size={24} aria-hidden="true" weight="light" />
  <span className="sr-only">Iniciar duelo</span>
</button>

{/* 4. Icono informativo standalone (no interactivo) — role + aria-label */}
<Trophy
  size={32}
  weight="light"
  role="img"
  aria-label="Victoria"
/>
```

---

## Combobox ARIA (shadcn Popover + Command)

El patrón Combobox de shadcn combina Popover + Command. La composición default
del docs falla 3 criterios WCAG 4.1.2 — añadir manualmente:

```tsx
function TierCombobox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const id = useId()

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          aria-haspopup="listbox"        // Fix 1: announce as combobox
          aria-expanded={open}            // Fix 2: toggle state
          aria-controls={`${id}-listbox`} // Fix 3: link to listbox
          aria-label="Seleccionar tier de entrada"
        >
          {value || 'Seleccionar tier...'}
        </button>
      </PopoverTrigger>
      <PopoverContent>
        <Command>
          <CommandList id={`${id}-listbox`} role="listbox">
            {['1 USDC', '5 USDC', '25 USDC'].map((tier) => (
              <CommandItem
                key={tier}
                value={tier}
                onSelect={() => { onChange(tier); setOpen(false) }}
                role="option"
                aria-selected={value === tier}
              >
                {tier}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
```

---

## Modal focus trap

shadcn/ui Dialog (built on Radix) handles focus trapping automatically. For custom modals,
use the native `<dialog>` element or the Radix Dialog primitive.

```tsx
// Preferred: shadcn/ui Dialog with proper labeling
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'

function WalletConnectModal({ open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Conectar wallet</DialogTitle>
        {/* Radix handles focus trap, Escape key, and focus return */}
        <div>
          <button>Ronin Wallet</button>
          <button>Ronin Waypoint</button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
```

For rare cases where you need a custom focus trap (avoid if possible):

```javascript
function openModal(modal) {
  const focusableElements = modal.querySelectorAll(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  );
  const firstElement = focusableElements[0];
  const lastElement = focusableElements[focusableElements.length - 1];

  modal.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      if (e.shiftKey && document.activeElement === firstElement) {
        e.preventDefault();
        lastElement.focus();
      } else if (!e.shiftKey && document.activeElement === lastElement) {
        e.preventDefault();
        firstElement.focus();
      }
    }
    if (e.key === 'Escape') {
      closeModal();
    }
  });

  firstElement.focus();
}
```

---

## Skip link (Tailwind v4)

```tsx
// In app/layout.tsx — first element inside <body>
<a
  href="#main-content"
  className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-background focus:text-foreground focus:px-4 focus:py-2 focus:rounded-md focus:ring-2 focus:ring-primary"
>
  Ir al contenido principal
</a>

{/* ... header/nav ... */}

<main id="main-content" tabIndex={-1}>
  {children}
</main>
```

---

## Error handling (React 19 + useId)

```tsx
import { useId, useState, useRef, useEffect } from 'react'

function DepositForm() {
  const id = useId()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const firstErrorRef = useRef<HTMLInputElement>(null)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const newErrors: Record<string, string> = {}
    // ... validation ...

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      firstErrorRef.current?.focus()
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      {Object.keys(errors).length > 0 && (
        <div role="alert" aria-live="assertive" className="text-destructive">
          {Object.keys(errors).length} error(es) encontrado(s).
        </div>
      )}

      <label htmlFor={`${id}-amount`}>Cantidad (USDC)</label>
      <input
        ref={errors.amount ? firstErrorRef : undefined}
        id={`${id}-amount`}
        type="number"
        aria-invalid={!!errors.amount}
        aria-describedby={errors.amount ? `${id}-amount-error` : `${id}-amount-hint`}
      />
      <p id={`${id}-amount-hint`} className="text-sm text-muted-foreground">
        Minimo 1 USDC
      </p>
      {errors.amount && (
        <p id={`${id}-amount-error`} className="text-sm text-destructive">
          {errors.amount}
        </p>
      )}
    </form>
  )
}
```

---

## Form labels

```tsx
import { useId } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'

function WalletAddressInput() {
  const id = useId()
  return (
    <div className="space-y-2">
      {/* shadcn Label + Input with proper association */}
      <Label htmlFor={`${id}-address`}>Direccion de wallet</Label>
      <Input
        id={`${id}-address`}
        placeholder="0x..."
        aria-describedby={`${id}-address-hint`}
      />
      <p id={`${id}-address-hint`} className="text-sm text-muted-foreground">
        Direccion Ronin (0x...) o nombre RNS (.ron)
      </p>
    </div>
  )
}
```

---

## Dragging movements (2.5.7)

Any drag interaction must have a single-pointer alternative. Applies to: sortable lists,
sliders, map panning, and any drag-based game mechanic.

```tsx
// If a game uses drag (e.g., card drag), always provide tap/click alternative
<button
  aria-label="Seleccionar carta"
  onClick={handleSelectCard}
>
  {/* Card content — tappable alternative to drag */}
</button>
```

---

## ARIA tabs (shadcn/ui Tabs)

shadcn/ui Tabs (Radix) handles ARIA automatically. Just provide accessible labels:

```tsx
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

function GameSelector() {
  return (
    <Tabs defaultValue="coinflip" aria-label="Seleccionar juego">
      <TabsList>
        <TabsTrigger value="coinflip">Cara o cruz</TabsTrigger>
        <TabsTrigger value="dice">Dados</TabsTrigger>
        <TabsTrigger value="higher-lower">Mayor/Menor</TabsTrigger>
      </TabsList>
      <TabsContent value="coinflip">{/* game config */}</TabsContent>
      <TabsContent value="dice">{/* game config */}</TabsContent>
      <TabsContent value="higher-lower">{/* game config */}</TabsContent>
    </Tabs>
  )
}
```

---

## Live regions and notifications

### Duel state announcements

```tsx
// Polite — matchmaking status
<div role="status" aria-live="polite" aria-atomic="true">
  {matchmakingStatus}
</div>

// Assertive — duel countdown
<div role="timer" aria-live="assertive" aria-atomic="true">
  El duelo comienza en {seconds} segundos
</div>

// Alert — errors
<div role="alert" aria-live="assertive">
  Error: fondos insuficientes para este tier.
</div>
```

### Toast notifications (Sileo)

```tsx
// Sileo toasts should announce to screen readers
// Ensure the toast container has aria-live
<div aria-live="polite" aria-atomic="true" className="toast-container">
  {/* toasts render here */}
</div>
```

### Notification helper

```typescript
function announceToScreenReader(message: string, urgency: 'polite' | 'assertive' = 'polite') {
  const container = document.getElementById(`${urgency}-announcer`)
  if (!container) return
  container.textContent = ''
  requestAnimationFrame(() => {
    container.textContent = message
  })
}
```

---

## Framer Motion reduced motion patterns

### Game result with accessible animation

```tsx
import { motion, useReducedMotion } from 'framer-motion'

function DiceResult({ value }: { value: number }) {
  const shouldReduceMotion = useReducedMotion()

  return (
    <motion.div
      initial={{
        opacity: 0,
        rotate: shouldReduceMotion ? 0 : 360 * 3,
        scale: shouldReduceMotion ? 1 : 0.3,
      }}
      animate={{ opacity: 1, rotate: 0, scale: 1 }}
      transition={{
        duration: shouldReduceMotion ? 0.15 : 0.8,
        type: shouldReduceMotion ? 'tween' : 'spring',
      }}
      role="status"
      aria-live="polite"
      aria-label={`Resultado del dado: ${value}`}
    >
      <span aria-hidden="true" className="text-6xl">{value}</span>
    </motion.div>
  )
}
```

### GSAP scroll animations (landing page)

```typescript
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

// Only animate for users who haven't requested reduced motion
gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
  gsap.from('.hero-title', {
    y: 50,
    opacity: 0,
    duration: 1,
    scrollTrigger: { trigger: '.hero', start: 'top 80%' },
  })
})
```

---

## vitest-axe — unit testing de accesibilidad (React 19)

`@axe-core/react` NO soporta React 18+. El reemplazo para unit tests es `vitest-axe`.

**Instalación**:
```bash
pnpm add -D vitest-axe
```

**Setup** (añadir a `vitest.setup.ts`):
```ts
import { configureAxe } from 'vitest-axe'

// Opcional: configurar reglas globales
configureAxe({
  rules: [
    // Desactivar regla de color contrast si los colores son CSS vars (no resueltos en jsdom)
    { id: 'color-contrast', enabled: false },
  ],
})
```

**Patrón básico**:
```ts
import { render } from '@testing-library/react'
import { axe } from 'vitest-axe'
import { DepositDialog } from '@/duel/deposit/DepositDialog'

describe('DepositDialog a11y', () => {
  it('tiene cero violaciones de accesibilidad', async () => {
    const { container } = render(<DepositDialog open onOpenChange={() => {}} />)
    expect(await axe(container)).toHaveNoViolations()
  })
})
```

**Limitaciones conocidas**:
- ⚠️ **NO usar `happy-dom`** — bug en `Node.prototype.isConnected` rompe axe. Usar `jsdom`
  o Vitest browser mode (Playwright) para tests más precisos.
- Los tests con jsdom no resuelven CSS vars → `color-contrast` puede dar falsos positivos.
  Deshabilitar esa regla en unit tests; verificar contraste en Lighthouse/manual.
- Detecta ~30-50% de violaciones WCAG — complementar siempre con testing manual.

**Flows críticos CryptoDuels que deben tener test de a11y**:
- `DepositDialog`, `WithdrawDialog`, `WalletConnectModal`
- `DuelResult` (anuncio de victoria/derrota)
- `TierSelector` (selección de tier antes del duelo)
- `MatchmakingStatus` (live region de búsqueda)

---

## Screen reader commands

Quick reference for testing CryptoDuels with screen readers.

| Action | VoiceOver (Mac) | NVDA (Windows) |
|--------|-----------------|----------------|
| Start/Stop | Cmd + F5 | Ctrl + Alt + N |
| Next item | VO + Right | Down arrow |
| Previous item | VO + Left | Up arrow |
| Activate | VO + Space | Enter |
| Headings list | VO + U, then arrows | H / Shift + H |
| Links list | VO + U | K / Shift + K |
| Landmarks | VO + U | D / Shift + D |
| Forms mode | Auto on focus | Enter on form field |
