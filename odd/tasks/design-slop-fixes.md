# Design slop fixes — audit impeccable/unslop-ui 2026-11-29

Fixes of the combined design audit (impeccable detector + unslop-ui + design review) on
apps/web. Scope: visual polish and a11y only — no logic, no data, no contracts.

## Specs

- S1: Text on the accent surface must hold WCAG 2.2 AA (≥4.5:1). Measured today:
  `--accent-foreground #ffffff` on `--accent #10b981` = 2.54:1 (fail). Fix in the token
  (conventions §visual: "Si un token tiene contraste insuficiente → fix en globals.css,
  nunca valor arbitrario"). Chosen ink: `#062b20` (dark-emerald ink, 6.02:1 on #10b981,
  keeps hue identity). Consumer sites keep classes; only the token changes.
- S2: Kickers/eyebrows (tiny uppercase/label block above a heading) are banned
  (impeccable craft-floor "Refuse" — a ban, not a default; unslop-ui U1). Decorative
  eyebrows are deleted: GamesSection "Juegos instantáneos", LobbyContentInner
  "DUELOS INSTANTÁNEOS"/"DUELOS DE HABILIDAD", LobbyContentInner "TARIFA DE ENTRADA",
  TransactionList "Actividad reciente", WalletOverviewInner "Tu billetera".
  Kept-on-purpose: HeroSection "En vivo en Ronin" (a real external link, real state —
  inline in HeroSection, EyebrowBadge deleted), numeric figure labels ("Disponible",
  "En escrow" — they label a figure, not a heading).
- S3: Functional text below 11px is a legibility failure (impeccable 11px floor).
  All `text-[10px]` labels in production components rise to `text-[11px]`
  (WithdrawPage, ClockRow, TierCard ×2, StatsBar, CommandPalette, LanguageSwitcher).
  EyebrowBadge removal (S2) covers GamesSection/Escape-row sites.
- S4: Decorative trailing arrows on buttons/links are removed (unslop-ui U21): the text
  already names the action; a screen reader reads the glyph aloud. Sites: SearchButton,
  GameCard (lobby, arrow badge in a circle), TransactionList "Ver todo el historial",
  WalletOption trailing arrow, HeroSection primary CTA arrow circle, CTASection arrow.
  Kept: ArrowsSquareOut (↗ meaning external link), directional back arrows
  (ArrowLeftIcon "Volver"), icons in toolbars.
- S5: Decorative icons without function are removed (unslop-ui U11): InfoIcon next to
  Escrow label (no tooltip/handler), ArrowCircleDown/Up inside Deposit/Withdraw buttons
  (label says it), SwordIcon in "Practicar sin dinero", ArrowsClockwiseIcon in "Jugar de
  nuevo" (×2: ResultState, CancelledState). Icon stays when it IS the control or carries
  meaning the text does not.
- S6: Badge "NUEVO" in ConnectWalletModal renders unconditionally (no real state) →
  deleted (U9). Badges "Próximamente", "demo", "En vivo" stay (real state).
- S7: Footer padding `px-20` (80px/side → 230px content at 390px) → `px-6` (24px).
- S8: Off-scale spacing steps to the 4px grid (unslop-ui U18): GamesSection `px-[18px]`
  → `px-5` (20px), StatsSection `py-[18px]` → `py-5`. EyebrowBadge `py-[5px]` dies with
  the component (S2).
- S9: Regressions are permanent: new gate `scripts/check-text-floor.mjs` fails on any
  `text-[10px]` in `apps/web/src` production files (warning-level for tests), wired to
  ci:local stage table + own pin test; EyebrowBadge physically deleted so a re-import is
  a type error; axe-core accessibility spec (existing gate) covers contrast at runtime.

## Tasks

- T0 — S(none): feature doc + Engram mirror (this + todo) · commit: none
- T1 — S1: token `--accent-foreground` swap + RED-GREEN on axe/contrast unit + docs tone note · commit: T1
- T2 — S2: delete eyebrows + EyebrowBadge component (Hero inline keeps link) + tests flip to absence · commit: T2
- T3 — S3: text-[10px] → text-[11px] in 6 production sites · commit: T3
- T4 — S4: remove trailing arrows in 6 sites + tests · commit: T4
- T5 — S5: remove decorative icons in 5 sites · commit: T5
- T6 — S6+S7: badge NUEVO + footer px-6 · commit: T6
- T7 — S8: spacing to grid · commit: T7 (rolled into T3 commit if diff small)
- T8 — S9: check-text-floor gate + stage table wiring + seen-failing proof · commit: T8
- T9 — S(all): E2E verification (detector 0 on home/wallet, a11y spec, screenshots) · commit: T9
- T10 — report to director · commit: none (push/PR = director's decision)

## Log

- L1 (2026-11-29, director verbatim): "hay que proceder a arreglar esto entonces: ### Lo
  que impeccable detectó corriendo contra el servidor real … [full audit findings: 12
  problems home + 6 billetera, contrast 2.5:1, 10px text, kickers x5, Geist font (NOT
  URGENT — doc CONVENTIONS wins, out of scope), nested cards ×3] … unslop-ui: eyebrows
  U1 (5 sitios), flechas decorativas U21 (6 sitios) … Aplica mejores prácticas y
  estándares de 2026"
- L1a (loader resolution): nested-cards ×3 come from DoubleBezelCard + GameCard outer
  bezel — this is a DELIBERATE bezel design system of the repo (DoubleBezelCard is a
  named component). Changing it is a redesign decision, not a slop fix → OUT (noted for
  the director), not in S-list.
- L1b (loader resolution): Geist font is pinned by docs/product/CONVENTIONS.md:161
  ("Tipografía: Outfit para títulos, Geist para cuerpo, prohibido Inter/Roboto/Arial").
  Doc > skill. Changing fonts needs a director ADR → OUT of this branch.

## Log (appendix — closure)

- L2 (2026-11-29): T0-T9 done, single commit 2e8974302 on fix/design-slop-audit
  (23,198 lines: 20k of them the vendored impeccable/unslop-ui skill assets; authored
  diff ~". ".q["88 insertions, 176 deletions across 36 files"]"). Slice recorded here per
  the delivery strategy: the vendored skill folders hold the audit tooling itself and go
  in the same reviewable unit.
- L2-evidence: impeccable detect home 12→6 (kicker/10px/nested-extra gone; remaining
  6 are pre-existing: dark-glow, line-length, Geist — doc-pinned OUT, nested-cards = the
  DoubleBezelCard deliberate system, OUT per L1a), /wallet 6→2 (contrast fail + kickers
  gone), /lobby 0. axe accessibility spec chromium 2/2 pass. Suites: 1,016 web tests
  green on touched areas, tsc 0, lint 0, stage pins 48/48.
- L2-permanence ledger: (1) contrast 2.54:1 → REDISEÑO token + pinned by
  accent-contrast.test.ts (RED observed: 2 tests failed on #ffffff); (2) 10px floor →
  REDISEÑO 11px + check-text-floor.mjs gate (seen failing: TF-G.1 fixture repo git +
  break-by-hand StatsBar) in ci:local stage text-floor; (3) eyebrows → REDISEÑO (component
  deleted, re-import = type error) + absence assertions in 4 suites; (4) arrows/icons/
  badge → skill pattern + rows in HOOKS-INVENTORY 2c. Font (doc-pinned) and nested-cards
  (bezel system) OUT per L1a/L1b — director's calls if wanted.

## Log (appendix — review round 2026-11-29, enterprise-review of this PR)

- L3 (enterprise-review R1-R3 on this PR): confirmed HIGH was an S1 regression
  class — --accent-foreground ink consumed off the accent surface: wallet icons
  2.28:1/2.68:1 (fixed with dedicated --wallet-{ronin,waypoint}-icon #ffffff,
  6.70:1/5.70:1, pinned AF.4/AF.5 ≥3:1 1.4.11); done-state/press
  text-on-accent-dark 4.06:1 (moved to bg-accent 6.02:1, guarded by the
  AF-P pair-scan which the R3 refuter proved HAD to be a whole-file cn()-aware
  scan, not per-line — the defect shape is a multiline cn()). Gate hardening:
  check-text-floor numeric band <11px (was 9|10px only), pre-push wiring at
  chain position 2c (was doc-only), fail-closed unreadable, quotepath off,
  untracked/empty fixtures. Dead API removed: WalletOption badge prop.
  Stats: this PR total across the 5 branch commits ≈ 88+/176− original fix,
  +~400/−100 review rounds (authored, vendored skills excluded).
