import path from 'node:path';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  resolve: {
    alias: {
      // Single source of truth for framer-motion mocking. See the mock file
      // for the design contract and which symbols are stubbed.
      'framer-motion': path.resolve(__dirname, 'src/test/__mocks__/framer-motion.tsx'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    pool: 'forks',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    env: {
      NEXT_PUBLIC_MOCK_MODE: 'true',
    },
    /**
     * Coverage thresholds — F3-G1 GATE-A enforced (TDD-ROADMAP post-2026-05-14).
     *
     * Baseline measured 2026-05-14 [PR feature/duels-aux-coverage]
     * (duels/ui aux coverage — DuelPlayerCard + SkillDuelContent. 19 tests
     * added across 2 NEW test files: DuelPlayerCard.tsx 5.88 → 100/97.61/100/100
     * LINES via 8 tests DPC.1-8 (variant winner/loser/draw/resolving branches +
     * resultText ≤3 vs >3 chars sizing + isYou bg-accent vs bg-opponent-blue
     * dot/label palette). SkillDuelContent.tsx 4.16 → 88.67/83.33/80/89.58 LINES
     * via 11 tests SDC.1-11 (MOCK mode bootstrap to playing + handleGameOver
     * outcome mapping win/draw/lose + PROD mode sentinel guard with
     * skill_duel:sentinel_outcome_skipped structured log + PROD pendingGameStart
     * consume-on-mount with CLEAR_PENDING_GAME_START dispatch + waiting phase
     * ChessGameStartListener WS subscribe + handlePlayAgain RESET_MATCH+queue
     * leave+router push + DuelNav hideBalance true in playing + DuelContextPill
     * outcome propagation). Real skill-duel-reducer used (NOT mocked). APPS/WEB
     * CRUZA 90% LINES Y 86% BRANCHES por primera vez):
     *   statements 90.44% / branches 86.45% / functions 87.48% / lines 91.64%
     *
     * Previous baseline 2026-05-14 [PR feature/duels-content-coverage]
     * (duels/ui DuelContent.tsx + ResultState.tsx final-mile coverage. 19 tests
     * added across 2 NEW test files: ResultState.tsx 16.66 → 100/100/100 LINES
     * via 8 tests RST.1-8 (outcome win/draw/lose heading + prize/loss/draw
     * summary + DuelPlayerCard variant mapping per outcome + txHash valid/null/
     * invalid-format gate for "Ver on-chain" link + onPlayAgain callback wiring
     * + "Volver al lobby" Link). DuelContent.tsx 41.93 → 90.32 LINES via 11
     * tests DUC.1-11 (IS_MOCK_MODE=false LiveDuelContent dynamic stub branch +
     * gamePlugin.resolutionMode skill vs vrf routing + MockVrfDuel phase
     * choosing/resolving/result/animating JSX swap + onPlayAgain push to
     * matchmaking with query params + DuelNav hideBalance true/false branches +
     * DuelContextPill outcome+prize wiring + gamePlugin falsy default name).
     * Residual uncov L34 (DuelFallback inside Suspense — never triggered in
     * vitest because children resolve synchronously) + L65-66 (next/dynamic
     * loader callback — stubbed out via next/dynamic mock returning a stub
     * identity). Honest tech-debt, NOT inflated):
     *   statements 88.48% / branches 82.75% / functions 85.77% / lines 89.62%
     *
     * Previous baseline 2026-05-14 [PR feature/games-coverage]
     * (games/chess + games/pong final-mile coverage. 23 tests added across
     * 5 test files: ChessBoard.tsx 76→97/92/92 lines via 8 tests CB.13-20 in
     * new ChessBoard.branches.test.tsx (handlePieceClick early returns +
     * handlePieceDrag own/opponent + handleSquareClick non-target/rejected +
     * prevPosition diff). ChessGame.tsx 51→95/80/84 lines via 10 tests CG.10-19
     * in new ChessGame.handlers.test.tsx (WS onMoveMade legal/illegal/idempotent
     * + onGameOver routing + onIllegalMoveRejected with/without preMoveFenRef +
     * useChessTimer onTimeout mock vs prod + useChessBot onMoveApplied real
     * chess.js move + structured log helpers via findStructuredLog). PongGame.tsx
     * 62→100/78/100 lines via 5 tests PG.11-15 (drawFrame branches captured
     * from usePongGameLoop cfg ref bridge: basic frame + timer ≤10s + sudden
     * death + serving overlay; mock bot module load failure via vi.doMock +
     * dynamic re-import + real timers for microtask flush). Both ChessBoard.test
     * and ChessGame.test split preventively into *.branches/*.handlers siblings
     * to stay under CLAUDE.md 400-LoC limit. APPS/WEB CRUZA 80% BRANCHES Y 88%
     * LINES por primera vez):
     *   statements 87.81% / branches 80.15% / functions 85.20% / lines 88.91%
     *
     * Previous baseline 2026-05-14 [PR feature/game-reducer-coverage]
     * (game-reducer.ts 94.23/91.54/100/95 → 98.07/97.18/100/100 LINES via 4
     * tests IFC.1-4 in new file reducer.invalid-payload.test.ts covering the
     * duel:force_cancelled invalid-payload guard log path. ws/state subdir
     * reaches 100% LINES. 2 statements residual at L133 + L204 are defensive
     * guards: unreachable type-narrow (`action.type !== 'WS_MESSAGE'` after
     * all other discriminants returned early) and short-circuit `&&` left-
     * falsy when `BOT_ADDRESS===''` in test env. Honest tech-debt, NOT
     * inflated):
     *   statements 85.31% / branches 78.69% / functions 83.78% / lines 86.24%
     *
     * Previous baseline 2026-05-14 [PR feature/use-websocket-coverage]
     * (useWebSocket.ts 84.38/69.44/78.57 → 99.22/90.28/92.86 via 11 tests
     * UW.E1-E9 + E5b + E8b in sibling file useWebSocket.error-paths.test.ts
     * — split for CLAUDE.md 400-LoC compliance. Covers: backpressure_drop,
     * invalid_json, invalid_payload_shape, top-level nonce, SIWE Error +
     * non-Error throw, flush_expired_dropped log, transport_error onerror,
     * auth_exhausted after MAX_AUTH_FAILURES, onclose post-unmount early
     * return, disconnect clears reconnect timer. 1 stmt + 7 branches + 1 fn
     * remain uncovered as honest tech-debt: defensive guards for non-string
     * event.data (Buffer/binary frames not used in protocol), `!isBrowser`
     * (SSR guard), `!isConnected || !address` partial-OR, and the initial
     * `useRef(() => {})` placeholder never invoked):
     *   statements 85.24% / branches 78.52% / functions 83.78% / lines 86.17%
     *
     * Previous baseline 2026-05-14 [PR feature/ws-coverage]
     * (WebSocketProvider.tsx 52→100/100/100/100 via 12 tests WP.8-15 covering
     * handleMessage flow: subscribe lifecycle + subscriber-throw error path
     * (Error + non-Error variants) + toast on server error with description
     * lookup + ERROR_DESCRIPTIONS fallback to raw code +
     * CHESS_GAME_NOT_FOUND silence + duel:resolved invalidate predicate
     * (4 mismatch shapes including null/non-object params) + duels.all
     * invalidate + match:found invalidate + chess:game_start ack drain via
     * deps-less useEffect after walking state machine to `matched` +
     * clearForceCancelled. ws/ subdir 95.83% → 100% on the provider):
     *   statements 84.63% / branches 77.91% / functions 83.49% / lines 85.57%
     *
     * Previous baseline 2026-05-14 [PR feature/web3-provider-coverage]
     * (Web3Provider.tsx 51 LoC composition root 0 → 100/100/100/100 in 5
     * tests WP.1-5 covering both IS_INTEGRATION branches + WagmiProvider
     * config injection + TantoProvider theme/clientId/CHAIN_ID wiring with
     * vi.hoisted mutable ref + getter for IS_INTEGRATION top-level const.
     * Pre-existing branch on Web3WalletBridge.tsx:36 `address ?? null`
     * race-window covered in W3B.9b (regla #15 NO diferir pre-existing).
     * wallet/providers/ subdir reaches 100/100/100/100):
     *   statements 83.89% / branches 77.06% / functions 82.93% / lines 84.82%
     *
     * Previous baseline 2026-05-13 [PR feature/pong-canvas-cov]
     * (EPIC PR D + CIERRE del EPIC games/animations — pong/ canvas + game-loop
     * 7 archivos cubiertos en 42 tests: PongCanvas (3 tests PC.1-3 ref forward),
     * PongForfeitButton (3 tests PFB.1-3 two-step confirm), PongResultBadge
     * (4 tests PRB.1-4 winnerId equality + aria-live), MockPongBot (5 tests
     * MPB.1-5 con crypto-random imprecision + paddle bounds clamp + maxDelta),
     * usePongInput (8 tests UPI.1-8 mouse/keyboard/touch + GAME_KEYS filter
     * + blur clears + unmount cleanup), usePongGameLoop (9 tests UGL.1-9 con
     * rAF stub + synthetic perfNow clock + scoring + timer expiry + sudden
     * death + crash recovery + paddle assignment per playerSide), PongGame
     * (10 tests PG.1-10 composition root con gameLoopCfgRef + forfeit two-click
     * timeout + a11y snapshot poll). pong/ subdir 19.73 → 80.59% statements
     * +60.86pp. APPS/WEB CRUZA 80% LINES Y 82% FUNCTIONS):
     *   statements 83.67% / branches 76.86% / functions 82.78% / lines 84.57%
     *
     * EPIC games/animations CERRADO (engram #1313):
     *   - dice/ + coin-flip/ ✅ PR A #365
     *   - higher-lower/ ✅ PR B #366
     *   - chess/ UI ✅ PR C #367
     *   - pong/ canvas + game-loop ✅ PR D (este)
     *
     * Previous baseline 2026-05-13 [PR feature/chess-ui-cov]
     * (EPIC PR C — chess/ UI 6 archivos cubiertos: MockChessBot (6 tests
     * MCB.1-6 con crypto-random spies), ClockRow (10 tests CR.1-10 con
     * fractional-second formato + 3 color states + active border), ChessControls
     * (7 tests CC.1-7 con 3 button states + mock vs production accept-draw
     * branch), useChessActions (24 tests UCA.1-24 sobre endGame/anticheat/
     * endGameFromServer/double-fire/checkGameState/handlePieceDrop mock+prod/
     * handleResign 2-click/handleDrawOffer mock auto-accept 1s/handleDrawAccept
     * — todos envueltos en act() + findStructuredLog helper para filtrar React
     * warnings del JSON parsing), ChessBoard (12 tests CB.1-12 con react-chessboard
     * mocked + capturedOptions ref bridge para invocar callbacks de selección),
     * ChessGame (9 tests CG.1-9 composition root con wsHandlersRef + actionsSpy
     * + sub-hooks stubbed). 68 tests añadidos. chess/ pasó 48.72 → 85.84% statements):
     *   statements 77.74% / branches 73.15% / functions 78.66% / lines 78.42%
     *
     * Previous baseline 2026-05-13 [PR feature/higher-lower-anim-cov]
     * (EPIC PR B — HigherLowerAnimation 439 LoC monolítico al 100/98.64/100/100
     * en 18 tests HLA.1-18: cubre 9-phase state machine + tie flow + normal
     * flow + reroll-scramble + REROLL_WINNER/LOSER mapping + invalid display
     * structured logs + forceSkip + unmount cleanup. higher-lower/ subdir
     * pasó de 29.03 → 100% statements):
     *   statements 72.61% / branches 67.75% / functions 74.39% / lines 73.13%
     *
     * Previous baseline 2026-05-13 [PR feature/games-anim-cov-backfill]
     * (PR A del EPIC games/animations — 6 archivos dice/+coin-flip/ al 99-100%:
     * DiceVisual (7 tests DV.1-7 incluye dot count + invalid face guard),
     * DiceField (5 tests DF.1-5 sobre 5 phase × isPlayerWinner branches),
     * DiceStatusText (8 tests DST.1-8 cubre 7 phases + score variants),
     * DiceAnimation (7 tests DA.1-7 con phaseRef mutable + clampFace boundary),
     * CoinVisual (7 tests CV.1-7 con float-precision tolerant assertion),
     * CoinFlipAnimation (8 tests CFA.1-8 con vi.useFakeTimers + state machine
     * + forceSkip data-reduce-motion + unmount cleanup). 38 tests añadidos.
     *
     * dice/ 65.38 → 98.07% statements. coin-flip 59.61 → 99.03% statements.
     * RÉCORD de sesión: +5.85pp branches, +6.26pp functions en un solo PR.
     *
     * Restante del EPIC games/animations (engram #1313 — sub-PRs B, C, D):
     *   B. higher-lower/HigherLowerAnimation 4.34% (439 LoC monolítico)
     *   C. chess/ UI: ChessBoard, ChessGame, ClockRow, ChessControls,
     *      MockChessBot, useChessActions (~750 LoC)
     *   D. pong/ canvas + game-loop: PongCanvas, PongGame, MockPongBot,
     *      usePongInput, usePongGameLoop (~600 LoC, canvas mock requerido):
     *   statements 69.78% / branches 63.31% / functions 71.12% / lines 70.75%
     *
     * Previous baseline 2026-05-13 [PR feature/landing-cov-backfill]
     * (post landing/ DOMAIN CLOSED — 12 archivos cubiertos al 100% en 50 tests:
     * CTASection (4 tests CTA.1-4), Footer (5 tests FT.1-5 con ThemeToggle +
     * LanguageSwitcher stubs), HowItWorksSection (6 tests HIW.1-6 con 4 steps
     * + dividers), GamesSection (5 tests GS.1-5 con 3 cards + comingSoon +
     * MiniGameBadges), HeroSection (6 tests HS.1-6 con dual CTA + trust badges),
     * StatsSection (3 tests SS.1-3 con 3 demo stats), LandingNav (1 test LN.1
     * delegation), LandingAnimations (3 tests LA.1-3 re-export identity),
     * HeroReveal (3 tests HR.1-3 con useGSAP timeline + 6 fromTo segments),
     * ScrollReveal (5 tests SR.1-5 single + stagger mode con vi.hoisted +
     * useEffect-deferred useGSAP mock), StatsCounter (5 tests SC.1-5 con
     * data-stat indexes + GSAP wiring), ScrollToButton (4 tests STB.1-4 con
     * rAF stub + cubic ease + missing-target branch).
     *
     * BUG FIX EN-PR: ScrollToButton.tsx tenía `!startTime` evaluando 0 como
     * falsy → animation freeze on origin cuando timestamp inicial es 0.
     * Cambio a `startTime === null` (filtro senior anti-aplazamiento). Sin
     * este fix, STB.3+STB.4 fallaban con [0, 0] en lugar del eased offset.
     *
     * Patrón nuevo establecido — GSAP mock con useEffect-deferred callback:
     *   vi.mock('@gsap/react', async () => {
     *     const React = await vi.importActual<typeof import('react')>('react');
     *     return { useGSAP: (fn) => React.useEffect(() => { fn(); }, []) };
     *   });
     * Razón: useGSAP del paquete real corre post-mount (useLayoutEffect). Si
     * el mock invoca el callback durante render, containerRef.current = null
     * y los early-returns disparan, evitando que el código bajo test corra):
     *   statements 67.31% / branches 58.43% / functions 68.42% / lines 68.08%
     *
     * Previous baseline 2026-05-13 [PR feature/duels-games-coverage-audit]
     * (post duels/+games/ quick wins — 5 archivos atomic cubiertos: DuelNav
     * 0→100/100/100, DuelContextPill 0→100/100/100 con buildContextLabel 4
     * branches phase×outcome, ResolvingState 0→100/100/100, ChessGameOverBadge
     * 66.66→100/100/100 con 5 REASON_LABEL enum + null branch, canvas-tokens
     * 0→100/100/100 con getComputedStyle stub. 30 tests DN.1-4 + DCP.1-7 +
     * RS.1-5 + CGOB.1-3 + CT.1-5. Resto de duels/+games/ (canvas/animation/
     * game-loop/bot-AI) documentado como future epic en engram, NO incluido
     * en este PR scope):
     *   statements 65.16% / branches 57.46% / functions 64.86% / lines 65.81%
     *
     * Previous baseline 2026-05-13 [PR feature/shared-ui-micro-coverage]
     * (post shared/ui/ micro-mejoras de branches — 3 archivos con dedicated tests:
     * table.tsx 75/100/75 → 100/100/100 (15 tests TBL.1-6 con it.each por
     * sub-component data-slot + className), DataTable.tsx 100/61.53/100 →
     * 100/84.61/100 (9 tests DT.1-9 con empty state + ariaLabel default +
     * sorting/pagination controlled state + isPlaceholder grouped column;
     * row.getIsSelected() true branch deferida honest tech-debt #1276 —
     * production no enable rowSelection), DoubleBezelCard.tsx 100/66.66/100 →
     * 100/100/100 (9 tests DBC.1-9 con 3 variants + className passthrough).
     * 36 tests añadidos en total):
     *   statements 64.68% / branches 56.60% / functions 63.86% / lines 65.42%
     *
     * Previous baseline 2026-05-13 [PR refactor/web3-provider-bridges]
     * (post Web3Provider opción D split — extract IntegrationWalletBridge +
     * Web3WalletBridge a archivos separados, Web3Provider queda composition root
     * 51 LoC. 24 tests IWB.1-10 + W3B.1-14 cubren ambos bridges. Cross-model
     * adversarial encontró 2 HIGH + 3 MEDIUM pre-existing, todos resueltos en
     * este PR: modal contract safety (show/hide safe defaults + diagnostic),
     * structured log shape Sentry-ready, throw symmetric en empty connectors,
     * typed test captured con WalletContextValue. Web3Provider.tsx queda 0%
     * honest tech-debt 51 LoC composition root, NO excluido. apps/web 65.35%):
     *   statements 64.62% / branches 56.36% / functions 63.58% / lines 65.35%
     *
     * Previous baseline 2026-05-13 [PR feature/shared-ui-dialog-coverage]
     * (post shared/ui/dialog.tsx 54.54 → 100/100/100 — 15 tests DG.1-15 covering
     * 10 sub-components data-slot wiring + showCloseButton true/false en
     * DialogContent + showCloseButton true/false en DialogFooter + className
     * passthrough en Overlay/Content/Title/Description/Header/Footer + DialogClose
     * standalone. Radix Dialog Portal pattern — usa document.body queries via
     * RTL screen, no requiere portal wrapper):
     *   statements 63.54% / branches 55.56% / functions 62.48% / lines 64.16%
     *
     * Previous baseline 2026-05-13 [PR feature/shared-ui-rich-shells-coverage]
     * (post shared/ui/ rich shells — 6 archivos cubiertos: ThemeToggle (100/100/100,
     * 7 tests TT.1-7 con matchMedia + localStorage), CommandPalette (100/88.88/100,
     * 11 tests CP.1-11 con cmdk + keydown + pressKey helper — branch 122
     * item.shortcut unreachable, future-extensibility code per interface),
     * FloatingNav (100/100/100, 13 tests FN.1-13 con usePathname + variant),
     * LanguageSwitcher (100/100/100, 4 tests LS.1-4 radio toggle), StickyFloatingNav
     * (100/100/100, 4 tests SFN.1-4 con mock-and-capture props), RouteError
     * (100/100/100, 4 tests RE.1-4 con error.digest branch). 43 tests total.
     * RÉCORD de sesión: +2.99pp functions, +2.16pp branches, +2.07pp lines.
     * shared/ui/ pasa de 43.33 → 93.33% statements. ErrorBoundary deferida
     * (next/error unstable_catchError API experimental sin patrón establecido)):
     *   statements 63.38% / branches 55.27% / functions 61.76% / lines 63.98%
     *
     * Previous baseline 2026-05-13 [PR feature/ws-shell-coverage]
     * (post ws/WsShell.tsx 0 → 100/100/100 — 6 tests WSH.1-WSH.5 covering
     * all 3 branches: IS_MOCK_MODE=true passthrough + wsUrl empty passthrough
     * + wsUrl undefined fallback + real-mode provider wrap. Reuses next/dynamic
     * synchronous mock pattern established in WalletShell test (engram #1284).
     * ws/ DOMAIN CLOSED — WebSocketProvider + useWebSocket already covered):
     *   statements 61.45% / branches 53.11% / functions 58.77% / lines 61.91%
     *
     * Previous baseline 2026-05-13 [PR feature/shared-ui-shells-coverage]
     * (post shared/ui/ atomic shadcn — 8 archivos al 100%: AppShell + badge +
     * card + input + separator + skeleton + button + USDCAmount. 62 tests
     * AS.1-2 + B.1-4 + C.1-4 + I.1-5 + S.1-5 + SK.1-3 + BT.1-7 + UA.1-8.
     * Patterns reaffirmed: data-variant/data-size attrs over className matching,
     * asChild Slot.Root pass-through assertion via getByRole('link'). Functions
     * delta record-of-PR: +1.85pp por surface count en primitives):
     *   statements 61.20% / branches 52.87% / functions 58.34% / lines 61.66%
     *
     * Previous baseline 2026-05-13 [PR feature/lm-coverage]
     * (post LiveMatchmaking.tsx 87.3/89.6/81.8 — 13 tests LM.1-LM.13 covering
     * tierId replace + address guard + ws.state warnings + queue:join send
     * (instant + skill game) + phase derivation (searching/found/error) +
     * ERROR_DESCRIPTIONS lookup + handleCancel + unmount cleanup queue:leave.
     * matchmaking/ domain CLOSED. apps/web cruza 60% lines threshold):
     *   statements 60.46% / branches 52.22% / functions 56.49% / lines 60.91%
     *
     * Previous baseline 2026-05-13 [PR feature/mm-content-coverage]
     * (post MatchmakingContent.tsx 91.7/85.1/69.2 — 12 tests MMC.1-MMC.11b
     * covering tierId replace branch + IS_MOCK_MODE fork + searching/found
     * phase transition + countdown push to /duel + skill-game preselection +
     * address fallback + cancel button. Uncovered: inner timer setInterval
     * callbacks + MatchmakingFallback Suspense; LobbyContent-pattern tech-debt):
     *   statements 58.69% / branches 49.77% / functions 55.20% / lines 59.13%
     *
     * Previous baseline 2026-05-13 [PR feature/matchmaking-aux-coverage]
     * (post matchmaking/ AUX — 6 archivos al 100%: ContextPill + FoundState +
     * MatchmakingNav + PlayerVsPlayer + SearchingState + mock-matchmaking.
     * 30 tests CP.1-3 + FS.1-7 + MN.1-5 + PVP.1-6 + SS.1-6 + MM.1-2.
     * LiveMatchmaking + MatchmakingContent (60+63 stmts) restantes para PR siguiente):
     *   statements 56.92% / branches 48.14% / functions 53.92% / lines 57.35%
     *
     * Previous baseline 2026-05-13 [PR feature/history-ui-coverage]
     * (post history/ui/ DOMAIN — 6 archivos cubiertos: HistoryEmptyState +
     * StatsRow + FilterBar + Pagination at 100/100/100; duel-columns 100/92.9/100;
     * HistoryContent 90/100/75. 33 tests HES.1-4 + SR.1-3 + FB.1-4 + PG.1-5 +
     * DC.1-10 + HC.1-7. Record-of-session functions delta +4.43pp + lines +2.46pp):
     *   statements 56.09% / branches 46.96% / functions 52.21% / lines 56.46%
     *
     * Previous baseline 2026-05-13 [PR feature/lobby-content-coverage]
     * (post LobbyContent.tsx 90/95.5/78.6 — 20 tests LC.1-LC.20 covering
     * resolveTierParam pure fn via URL load + initial render + game mode
     * switching + handleSearch routing + IS_MOCK_MODE gate. Skeleton
     * (LobbyContentSkeleton) deferred as tech-debt — vi.doMock + Suspense
     * fallback has weak isolation in vitest 4.1, engram #1276 honest-coverage
     * disqualifies inflating via brittle test setup):
     *   statements 53.80% / branches 45.53% / functions 47.78% / lines 54.00%
     *
     * Previous baseline 2026-05-13 [PR feature/lobby-aux-coverage]
     * (post lobby/ AUX coverage — 6 archivos al 100%: SearchButton + StatsBar
     * + TierCard + TierGrid + GameCard + mock-lobby. 36 nuevos tests covering
     * SB.1-SB.5 + SBR.1-SBR.6 + TC.1-TC.5 + TG.1-TG.4 + GC.1-GC.8 + ML.1-ML.2.
     * LobbyContent.tsx restante pendiente):
     *   statements 52.65% / branches 44.67% / functions 46.21% / lines 52.90%
     *
     * Previous baseline 2026-05-13 [PR feature/wallet-shell-coverage]
     * (post WalletShell.tsx 100/100/100 — 4 tests WS.1-WS.4 covering both
     * IS_MOCK_MODE branches via next/dynamic synchronous mock, closes engram
     * tech-debt #1255 originally deferred for needing dynamic-import mock):
     *   statements 51.75% / branches 43.04% / functions 44.65% / lines 52.04%
     *
     * Previous baseline 2026-05-13 [PR feature/mock-wallet-context-coverage]
     * (post context/ DOMAIN CLOSED at 100% — MockWalletProvider +
     * MockWalletShellInner, 18 tests covering connect/disconnect state machine
     * + assertMockMode production-leak guard + ConnectWalletModal onOpenChange
     * defensive guard branches (mock-and-capture pattern) + useWallet re-export
     * identity contract + WithdrawPage WP.17d non-Error rejection coverage
     * follow-up from PR #347):
     *   statements 51.43% / branches 42.96% / functions 43.93% / lines 51.76%
     *
     * Previous baseline 2026-05-13 [PR feature/deposit-page-coverage] (post
     * deposit/ DOMAIN CLOSED at 100% — DepositPage.tsx + StepIndicator.tsx, 35
     * tests covering 8-step approve+deposit state machine + visualStep mapping
     * + inline StepBadge progress (data-state) + IS_MOCK_MODE guard +
     * StepIndicator ARIA semantics + dead-code removal of type-unreachable
     * defensive ternaries in step 1 + R3 cross-model fixes: AmountInput
     * `disabled` prop propagation (busy = locked), real sub-components
     * rendered (a11y integration), zero+dust balance edge cases,
     * data-state attributes on StepBadge + connector):
     *   statements 50.53% / branches 42.68% / functions 42.65% / lines 50.83%
     *
     * Previous baseline 2026-05-13 [PR feature/withdraw-page-coverage] (post
     * WithdrawPage.tsx 100/100/100 — 22 tests WP.1-WP.19 covering render contract
     * + state machine + IS_MOCK_MODE guard + double-submit gate + magic-string
     * fallback fix + handler-level error catch defense-in-depth):
     *   statements 49.59% / branches 39.75% / functions 41.94% / lines 49.94%
     *
     * Previous baseline 2026-05-13 [PR #346 feature/connect-coverage-100] (post
     * connect/ domain CLOSED at 100% — WalletOption + ConnectWalletModal each
     * at 100/100/100):
     *   statements 48.67% / branches 37.75% / functions 41.36% / lines 49.14%
     *
     * Earlier baseline 2026-05-13 [PR #345 feature/balance-transaction-list-coverage]
     * (post balance/ domain CLOSED, 5 files at 100%):
     *   statements 48.00% / branches 36.60% / functions 40.08% / lines 48.43%
     *
     * Earlier baseline 2026-05-13 (post AmountInput + QuickAmountPills → 100/100/100/100,
     * NO exclusions added — Web3Provider remains at 0% visible as tech-debt per
     * R3 cross-model HIGH finding: the file has 2 bridges with observable logic
     * that excluding the whole file would bury. See engram tech-debt/web3-provider-bridges):
     *   statements 46.75% / branches 35.46% / functions 38.46% / lines 47.06%
     *
     * Earlier baseline 2026-05-13 (post useDepositFlow.ts → 100/100/100/100):
     *   statements 46.33% / branches 34.76% / functions 37.6% / lines 46.63%
     *
     * Threshold strategy: floor = baseline − 2pp tolerance, NOT rounded to
     * integer. Integer rounding silently inflates the tolerance up to ~0.75pp
     * (e.g., 48.67% baseline rounded to 46% floor = 2.67pp drift, which
     * accumulates across PRs). Lower than worker because frontend has more
     * UI-only surface (icons, animations, layout shells) that are inherently
     * low-test-density, plus all the e2e flows that Playwright covers but
     * don't show up here. The grow path to GATE-A 80% lines is documented
     * in TDD-ROADMAP Phase 3.
     *
     * R3 cross-model HIGH (PR feature/connect-domain-coverage): the prior
     * integer floors (44/33/36/45) violated the 2pp policy by up to 0.75pp
     * per metric. Tightened to honor the stated rule. Future PRs must keep
     * floor = baseline − 2.0 (precise, not vibes-based).
     *
     * The PR that bumps the floor must update both numbers AND baseline date.
     * Crossing DOWNWARD fails CI (the regression you want to catch); crossing
     * UPWARD is the natural state — tighten via dedicated PR.
     */
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'node_modules/',
        'dist/',
        '.next/',
        '**/*.test.{ts,tsx}',
        '**/*.spec.{ts,tsx}',
        '**/*.property.test.{ts,tsx}',
        '**/types.ts',
        'src/test/**',
        'src/**/*.d.ts',
      ],
      thresholds: {
        statements: 88.44,
        branches: 84.45,
        functions: 85.48,
        lines: 89.64,
      },
    },
  },
});
