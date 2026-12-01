# CryptoDuels-Specific Adaptations

> **Motion v12 (2026)**: todos los imports de animación usan `"motion/react"`, no `"framer-motion"`. Actualizar en toda la codebase. `$MotionConfig$` `reducedMotion="user"` en el root del app para política site-wide.
> **Phosphor (v2.1.8+)**: los exports sin sufijo están deprecados — importar siempre `TrophyIcon`, `MinusIcon`, etc. desde `@phosphor-icons/react` ([release](https://github.com/phosphor-icons/react/releases/tag/v2.1.8)). El lockfile actual resuelve 2.1.10, así que la regla ya aplica.
> **Rutas (Next 16.2+)**: transiciones de página con `<Link transitionTypes={[...]}>` nativo ([docs](https://nextjs.org/docs/app/api-reference/components/link)), no con JS de animación en el bundle.
> **WWDC 2026** (session 102): refinamientos de Liquid Glass en las releases 27 — el material difunde mejor contenido complejo, gana borde oscurecido + specular más brillante, y la transparencia es personalizable en Settings con un slider de ultra clear a fully tinted. Para web no cambia el CSS: sí refuerza la regla de HIG de no usar glass en el content layer ([HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)).
> **Motion 14.x**: el repo resuelve 14.14.0 (pin `^14.8.0`); features nuevas, breaking y aplicacion a pantallas de duelo en SKILL.md §1.18.
> **Motion v12 features**: `visualDuration` para tuning de springs, `restDelta`/`restSpeed` para control de fin de animación, `skipInitialAnimation` para scroll/drag values.

Applying Apple design philosophy to a dark-mode P2P gaming platform with USDC.

## Context Shift: Apple → Gaming

Apple designs for broad consumer products (bright, accessible, neutral). CryptoDuels is:
- **Dark-first**: gaming context, low-light usage, OLED-optimized
- **High stakes**: real USDC, real money — amounts must feel weighty
- **Emotionally charged**: wins and losses have real emotional impact
- **Time-sensitive**: matchmaking, timers, VRF resolution — urgency matters
- **Competitive**: P2P duels — the experience must feel exciting, not clinical

The adaptation: keep Apple's STRUCTURE (physics, hierarchy, restraint) but shift the EMOTIONAL REGISTER from calm/neutral to excited/competitive.

---

## 1. USDC Amounts — Weight & Importance

USDC amounts represent real money. They must feel IMPORTANT:

### Visual Treatment

```tsx
// USDC amount — monospace, large, bold, accent-adjacent
<span className="font-geist-mono tabular-nums text-2xl font-bold text-text-primary">
  {formatUnits(amount, 6)} <span className="text-lg font-normal text-text-muted">USDC</span>
</span>
```

- Always `font-geist-mono` + `tabular-nums` (numbers must align, never shift)
- The number itself is bold and primary-colored — it's the most important data on screen
- "USDC" label is smaller and muted — supporting context, not primary
- Never animate the number itself during a value change — use a brief crossfade

### Amount Change Animation

When a balance changes (deposit, withdrawal, win, loss):

```tsx
// Balance increase — green flash, number counts up
<motion.span
  key={balance}
  initial={{ opacity: 0, y: -8, color: "var(--color-success)" }}
  animate={{ opacity: 1, y: 0, color: "var(--color-text-primary)" }}
  transition={{ ...springPresets.snappy }}
>
  {formatBalance(balance)}
</motion.span>

// Balance decrease — red flash (brief), number counts down
// The red should be BRIEF (200ms) then return to neutral
// Don't leave the number red — that feels like an error, not a cost
```

---

## 2. Game Animations — Anticipation → Climax → Resolution

Every game result follows a three-act structure:

### Act 1: Anticipation (builds dopamine)
- Duration: 1.5-3 seconds
- Animation: the game element is in motion, building tension
- Sound: rising pitch or increasing tempo (if audio enabled)
- Visual: pulsing glow, accelerating rotation, narrowing possibilities

### Act 2: Climax (the reveal)
- Duration: 200-400ms
- Animation: dramatic reveal — scale up, bounce, flash
- Sound: impact, resolution tone
- Visual: the result appears with force — spring with bounce 0.3-0.4

### Act 3: Resolution (settle + emotional response)
- Duration: 500-800ms
- Animation: result settles, context appears (win/loss amount, new balance)
- Sound: celebratory or consolation tone
- Visual: win = emerald glow + upward motion; loss = subtle fade + neutral

### Per-Game Adaptations

**Coin Flip:**
```
Act 1: Coin spins in 3D (accelerating rotation, Y-axis)
       → decelerating over 2 seconds
Act 2: Coin lands with a BOUNCE (spring, bounce: 0.4)
       → face revealed with scale pulse
Act 3: Win/loss overlay slides up from bottom (spring, smooth)
```

**Dice Roll:**
```
Act 1: Dice tumbles across surface (physics simulation or pre-rendered)
       → multiple bounces, each smaller than the last
Act 2: Dice settles on final face (last bounce, spring settle)
       → number glows briefly
Act 3: Comparison animation — your roll vs opponent's roll
       → higher number scales up, lower scales down
```

**Higher/Lower:**
```
Act 1: Card/number is face-down, slight wobble (anticipation)
       → user's choice is locked in, tension builds
Act 2: Card flips with 3D transform (rotateY 0→180)
       → number reveals with spring scale
Act 3: Comparison — arrows or size show higher/lower
       → result appears with appropriate emotion
```

---

## 3. Matchmaking — Excitement, Not Anxiety

Waiting for an opponent is the most vulnerable moment — the user might leave. The experience must feel:
- **Active**: something is happening, not just "waiting"
- **Progressive**: a sense of forward motion, not static
- **Social proof**: other players exist, the pool is alive
- **Controllable**: the user can cancel anytime (prominently)

### Matchmaking Animation Flow

```
Phase 1 (0-3s): "Searching for opponent..."
  → Pulsing radar/sonar effect — expanding rings from center
  → Your avatar on one side, empty slot with shimmer on the other
  → Spring-based pulse: scale 1.0 → 1.05, repeat

Phase 2 (3-10s): "Matching skill level..."
  → Rings accelerate slightly — something is happening
  → Brief "near match" flickers (opponent silhouette appears/fades)
  → This creates anticipation even if the match isn't close yet

Phase 3 (match found): "Opponent found!"
  → Rings contract rapidly (spring, snappy)
  → Opponent avatar springs in from the empty slot (bouncy)
  → Both avatars pulse once in sync (connected feeling)
  → Brief 1-second "face off" display before game starts
```

### Cancel Button

Always visible, always accessible. NOT hidden or de-emphasized:
- Position: bottom of matchmaking screen, full-width
- Style: secondary button (not accent), but large touch target
- Animation: none on the cancel button itself — it should feel stable while everything else is animated

---

## 4. Win/Loss Results — Emotional Impact Without Garish

### Win State

The win should feel EARNED and SATISFYING, not like a casino jackpot:

```tsx
// Win result — emerald accent, upward motion, spring celebration
<motion.div
  initial={{ opacity: 0, scale: 0.9, y: 20 }}
  animate={{ opacity: 1, scale: 1, y: 0 }}
  transition={springPresets.bouncy}
>
  <div className="text-center">
    {/* Checkmark or trophy icon — springs in with bounce */}
    <motion.div
      initial={{ scale: 0, rotate: -45 }}
      animate={{ scale: 1, rotate: 0 }}
      transition={{ ...springPresets.playful, delay: 0.2 }}
    >
      <TrophyIcon weight="light" className="text-accent size-16" />
    </motion.div>

    {/* Amount won — counts up from 0 */}
    <p className="font-geist-mono tabular-nums text-3xl font-bold text-accent mt-4">
      +{formatUSDC(amount)} USDC
    </p>
  </div>
</motion.div>
```

Colors: emerald/accent glow, NOT gold/yellow (casino association). Upward motion (lifting, ascending). NO confetti, NO particles, NO fireworks — that is casino aesthetic.

### Loss State

The loss should be acknowledged but NOT punishing:

```tsx
// Loss result — subdued, respectful, quick to dismiss
<motion.div
  initial={{ opacity: 0, scale: 0.95 }}
  animate={{ opacity: 1, scale: 1 }}
  transition={springPresets.smooth}
>
  <div className="text-center">
    {/* Subtle icon — no dramatic failure imagery */}
    <div className="size-16 rounded-full bg-muted flex items-center justify-center mx-auto">
      <MinusIcon weight="light" className="text-text-muted size-8" />
    </div>

    {/* Amount lost — muted, not red */}
    <p className="font-geist-mono tabular-nums text-xl text-text-muted mt-4">
      -{formatUSDC(amount)} USDC
    </p>

    {/* Immediate re-engagement — "Play again" as primary action */}
    <motion.button
      className="mt-8 ..."
      whileTap={{ scale: 0.97 }}
      transition={{ type: "spring", stiffness: 400, damping: 17 }}
    >
      Jugar de nuevo
    </motion.button>
  </div>
</motion.div>
```

- NO red color on the amount (red = error/danger, not "you lost a duel")
- Muted treatment — acknowledged, not dramatized
- "Play again" button appears immediately and prominently — re-engagement loop
- The loss animation is FASTER than the win animation — don't dwell on it

### Emotional Timing Asymmetry

| State | Anticipation | Reveal | Settle | Total |
|-------|-------------|--------|--------|-------|
| Win | 2-3s | 400ms | 600ms | ~3.5s |
| Loss | 1-2s | 250ms | 300ms | ~2s |

Win takes longer because the dopamine buildup IS the reward. Loss is fast because prolonging a negative emotion creates resentment toward the product.

---

## 5. Deposit/Withdraw Flows — Trust & Security

Money operations need to feel SAFE and CERTAIN:

### Principles
- Every step has clear feedback — "Processing...", "Confirming...", "Complete"
- Amounts are always displayed prominently with monospace
- Success uses a satisfying checkmark animation (spring, bouncy)
- Progress indicators are determinate when possible (not just a spinner)
- Error recovery is immediate — clear what went wrong, clear how to fix it

### Deposit Flow Animation

```
Step 1: Amount entry
  → Input focuses with subtle border glow (accent at 20% opacity)
  → USDC balance shown as context (muted, smaller)

Step 2: Approval transaction
  → "Approving USDC..." with progress indicator
  → Wallet icon pulses gently (spring, subtle)

Step 3: Deposit transaction
  → "Depositing..." with progress indicator
  → Amount "moves" from wallet to vault (subtle directional animation)

Step 4: Success
  → Checkmark springs in (bouncy)
  → New balance counts up to include deposit
  → Brief emerald glow on the balance number
```

### Withdraw Flow Animation

Same structure, reversed direction. The amount "moves" from vault to wallet.

---

## 6. Navigation & Layout — Dark Gaming Context

### Surface Elevation (Dark Mode)

| Layer | Token | Hex (approx) | Use |
|-------|-------|-------------|-----|
| Base | `--background` | `#0A0A0A` | Page background |
| Level 1 | `--background-subtle` | `#141416` | Cards, sections |
| Level 2 | `--card` | `#1C1C1E` | Active cards, selected items |
| Level 3 | `--muted` | `#27272A` | Popovers, dropdowns |
| Level 4 | `--border` | `#3A3A3C` | Borders, dividers |

Each level is ~10-15 lightness steps higher. The brain perceives lighter = closer.

### Navigation

- Tab bar at bottom on mobile (thumb-reachable, Apple pattern)
- Active tab uses accent color — ALL other tabs are neutral
- Navigation transitions: slide from right for forward, slide from left for back — implementar con `<Link transitionTypes={["slide-in"]}>` nativo de Next.js (desde v16.2.0, [docs](https://nextjs.org/docs/app/api-reference/components/link)), no con JS de animación por ruta
- Spring preset: `smooth` para transiciones animadas in-page (modales, acordeones), `snappy` para tab switches

### Game Selection Grid

- Cards with Level 1 surface, hover lifts to Level 2 (shadow + background shift)
- Active game selection: accent border + slight scale (1.02) with spring
- Tier selection within a game: horizontal pills, accent background for selected
- One game, one tier, one action ("Find duel") — progressive disclosure

---

## 7. Emotional Color Usage

| Emotion | Color Token | Use Case | Animation |
|---------|------------|----------|-----------|
| Interactive | `--accent` (emerald) | Buttons, links, active states | Steady, no pulse |
| Win / Success | `--accent` (same emerald) | Win amount, deposit success | Brief glow, spring bounce |
| Loss | `--text-muted` | Loss amount, opponent won | Subdued, fast fade |
| Error | `--destructive` (red) | Failed transaction, network error | Shake + brief red border |
| Warning | `--warning` (amber) | Low balance, high fee tier | Steady, not animated |
| Info | `--text-muted` | Help text, tooltips | Static |

Key rule: the SAME accent color for both "interactive" and "win/success" — this creates a positive association with the brand color. Winning FEELS like the brand. Loss uses neutral — it's not branded, it's just a fact.

---

## 8. Sound Design Principles (Future)

When audio is implemented, follow Apple's sound philosophy:
- Sounds should be SHORT (< 500ms) and SUBTLE
- Use audio cues for: match found, game result, transaction complete
- NEVER auto-play background music or ambient sound
- Respect system mute/vibrate settings
- Haptic feedback on mobile: light tap for button press, medium for result, heavy for win
