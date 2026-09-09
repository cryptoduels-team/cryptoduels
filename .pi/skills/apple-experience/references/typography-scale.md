# Typography Scale Reference

Mapping Apple's type system to CryptoDuels web stack (Outfit + Geist Sans + Geist Mono).

## Font Stack

| Role | Font | Tailwind Class | Context |
|------|------|---------------|---------|
| Display / Headlines | Outfit | `font-outfit` | Page titles, hero text, section headers |
| Body / UI | Geist Sans | `font-geist-sans` | Paragraphs, labels, buttons, navigation |
| Code / Data | Geist Mono | `font-geist-mono` | USDC amounts, addresses, stats, timers |

## Type Scale — Apple HIG → Tailwind Mapping

Based on Apple's text styles, adapted for web viewport sizes.

### Mobile-First Scale (base = 16px)

| Apple Style | Size | Tailwind | Weight | Tracking | Leading | CryptoDuels Use |
|------------|------|---------|--------|----------|---------|-----------------|
| Large Title | 34px | `text-3xl md:text-4xl` | `font-bold` (700) | `tracking-tighter` | `leading-none` | Page headers, hero headlines |
| Title 1 | 28px | `text-2xl md:text-3xl` | `font-bold` (700) | `tracking-tight` | `leading-tight` | Section titles, game names |
| Title 2 | 22px | `text-xl md:text-2xl` | `font-bold` (700) | `tracking-tight` | `leading-tight` | Subsection headers, tier names |
| Title 3 | 20px | `text-lg md:text-xl` | `font-semibold` (600) | `tracking-tight` | `leading-snug` | Card titles, group headers |
| Headline | 17px | `text-base md:text-lg` | `font-semibold` (600) | `tracking-normal` | `leading-normal` | Emphasized labels, nav items |
| Body | 17px | `text-base` | `font-normal` (400) | `tracking-normal` | `leading-relaxed` | Primary content, descriptions |
| Callout | 16px | `text-sm md:text-base` | `font-normal` (400) | `tracking-normal` | `leading-relaxed` | Secondary content, help text |
| Subhead | 15px | `text-sm` | `font-normal` (400) | `tracking-normal` | `leading-normal` | Tertiary content, metadata labels |
| Footnote | 13px | `text-xs md:text-sm` | `font-normal` (400) | `tracking-wide` | `leading-normal` | Annotations, timestamps |
| Caption 1 | 12px | `text-xs` | `font-normal` (400) | `tracking-wide` | `leading-normal` | Labels, captions, tags |
| Caption 2 | 11px | `text-[11px]` | `font-normal` (400) | `tracking-wider` | `leading-normal` | Minimum size — legal, disclaimers |

### Responsive Scaling

Headlines scale UP on desktop (more screen = more impact):

```
Mobile:   text-3xl  → 30px
Tablet:   text-4xl  → 36px
Desktop:  text-5xl  → 48px
Large:    text-6xl  → 60px (hero only)
```

Body text stays CONSTANT — readability doesn't change with screen size:

```
All sizes: text-base → 16-17px
Max width: max-w-[65ch] (optimal reading line length)
```

## Weight Hierarchy System

Apple's primary hierarchy tool is WEIGHT, not color.

### The Weight Ladder

| Level | Weight | Tailwind | Purpose |
|-------|--------|---------|---------|
| Primary emphasis | Bold (700) | `font-bold` | Titles, primary data, CTAs |
| Secondary emphasis | Semibold (600) | `font-semibold` | Subtitles, labels, nav active |
| Standard content | Regular (400) | `font-normal` | Body text, descriptions |
| De-emphasized | Regular (400) + muted color | `font-normal text-text-muted` | Metadata, secondary info |

### Hierarchy Construction Pattern

```
WRONG (color-only hierarchy):
  Blue bold title           → color doing the work
  Gray medium subtitle      → color doing the work
  Light gray body           → color doing the work

RIGHT (weight-first hierarchy):
  Bold title (same color)   → weight creates emphasis
  Regular subtitle          → weight reduction = less important
  Regular body (muted)      → color only for tertiary de-emphasis
```

The top 2 levels should use the SAME text color (`text-text-primary`). Only the 3rd level drops to `text-text-muted`. This is the Apple pattern — hierarchy through weight, color as a last resort.

## Spacing Ratios

Based on Apple's 8pt grid, adapted for Tailwind's 4px base.

### Vertical Rhythm

| Context | Spacing | Tailwind | Notes |
|---------|---------|---------|-------|
| Between sections | 64-96px | `py-16 md:py-24` | Maximum breathing room |
| Between content groups | 32-48px | `space-y-8 md:space-y-12` | Clear group separation |
| Between heading + body | 16-24px | `mt-4 md:mt-6` | Connected but distinct |
| Between paragraphs | 16-24px | `space-y-4 md:space-y-6` | Comfortable reading |
| Between related items | 8-12px | `space-y-2 md:space-y-3` | Tight grouping |
| Between label + input | 8px | `space-y-2` | Clearly paired |
| Between icon + text | 8px | `gap-2` | Inline pairing |

### Horizontal Rhythm

| Context | Spacing | Tailwind | Notes |
|---------|---------|---------|-------|
| Page margins (mobile) | 16px | `px-4` | Compact but not cramped |
| Page margins (tablet) | 32px | `md:px-8` | More breathing room |
| Page margins (desktop) | 64px | `lg:px-16` | Generous margins |
| Card internal padding | 24-32px | `p-6 md:p-8` | Comfortable content area |
| Button horizontal padding | 16-24px | `px-4 md:px-6` | Proportional to text |
| Grid gaps | 16-24px | `gap-4 md:gap-6` | Consistent grid rhythm |

### The 3:1 Grouping Ratio

The gap BETWEEN groups must be ~3x the gap WITHIN groups. This creates visual clustering:

```
Group A items:    space-y-2 (8px within)
[gap: space-y-8] (32px between — 4x ratio)
Group B items:    space-y-2 (8px within)
```

The brain automatically perceives items with small gaps as related, and items with large gaps as separate groups. No lines or borders needed.

## Monospace for Data

USDC amounts, wallet addresses, game stats, and timers use `font-geist-mono`:

```tsx
// USDC amounts — always monospace, tabular numbers
<span className="font-geist-mono tabular-nums">
  {formatUSDC(amount)} USDC
</span>

// Wallet addresses — monospace, truncated
<span className="font-geist-mono text-xs tracking-wide">
  {truncateAddress(address)}
</span>

// Game stats — monospace for alignment
<span className="font-geist-mono tabular-nums font-semibold">
  {winRate}%
</span>

// Timers — monospace to prevent layout shift
<span className="font-geist-mono tabular-nums">
  {minutes}:{seconds.toString().padStart(2, '0')}
</span>
```

`tabular-nums` is critical for numbers that change — it prevents layout shift because each digit occupies the same width.

## OpenType Features

For Geist/Outfit in Tailwind v4.2+:

```css
/* Enable in globals.css */
body {
  font-feature-settings: "kern" 1, "liga" 1;
}

/* Monospace specific */
.font-geist-mono {
  font-feature-settings: "kern" 1, "liga" 0, "tnum" 1;
  font-variant-numeric: tabular-nums;
}
```

- `kern`: kerning (letter spacing optimization)
- `liga`: ligatures (connected letter pairs)
- `tnum`: tabular numbers (fixed-width digits)
- Ligatures OFF for monospace — they obscure code/data readability
