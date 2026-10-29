'use client';

import { AnimatePresence } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { GameResult } from '@/games/types';
import { usePracticeMachine } from '@/practice/hooks/usePracticeMachine';
import type { PracticeGameId, PracticeResult } from '@/practice/types';
import { ChessBoardPreview } from '@/practice/ui/ChessBoardPreview';
import { PracticeBottomStrip } from '@/practice/ui/PracticeBottomStrip';
import { PracticeChessGame } from '@/practice/ui/PracticeChessGame';
import { PracticeChoosingState } from '@/practice/ui/PracticeChoosingState';
import { PracticeContextPill } from '@/practice/ui/PracticeContextPill';
import { PracticeInstantAnimation } from '@/practice/ui/PracticeInstantAnimation';
import { PracticePongGame } from '@/practice/ui/PracticePongGame';
import { PracticeResultState } from '@/practice/ui/PracticeResultState';
import { BOT_ADDRESS, GAME_LIST, PLAYER_ADDRESS } from '@/practice/ui/practice-game-list';
import { cn } from '@/shared/lib/cn';

interface PracticeContentProps {
  /** Optional: skip the choosing phase and go straight to this game. */
  initialGameId?: PracticeGameId;
}

// ── PracticeContent — main orchestrator ──────────────────────────────────────

/**
 * Orchestrates the full practice mode flow:
 *   choosing → playing → (animation for instant games) → result
 *
 * Phase notes:
 *  - Instant games (coin-flip, dice, higher-lower): dispatches resolveInstantGame()
 *    when entering playing phase. State immediately transitions to `result` in
 *    the reducer. PracticeContent then shows the animation using the resolved
 *    result; when the animation completes, transitions to the result screen.
 *  - Interactive games (chess, pong): mounts PracticeChessGame / PracticePongGame
 *    which call onGameOver(result) when the game ends. PracticeContent then shows
 *    the result screen directly.
 *
 * WCAG 2.2:
 *  - aria-live="polite" on the phase container for phase change announcements.
 *  - Focus moves to the heading on phase change (choosing → result).
 */
export function PracticeContent({ initialGameId }: PracticeContentProps) {
  const { state, actions } = usePracticeMachine();
  const router = useRouter();

  // For instant games: track whether the animation has finished playing.
  // When state.phase === 'result' but animationDone === false → show animation.
  // When animationDone === true → show PracticeResultState.
  const [animationDone, setAnimationDone] = useState(false);

  // Difficulty — purely visual in the current practice flow (no logic wired).
  // Kept local so the practice machine stays unchanged (S9).
  type Difficulty = 'easy' | 'medium' | 'hard';
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');

  // Result heading ref — focus is moved here on entering result phase.
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);
  const choosingHeadingRef = useRef<HTMLHeadingElement>(null);
  // Guard: skip the initial mount fire for the choosing focus effect.
  // Focus should only move to the choosing heading on phase transitions
  // (i.e., after a restart), not on first render.
  const hasMountedRef = useRef(false);

  // On mount or when initialGameId is set, auto-select the game.
  // `actions` is referentially stable (see usePracticeMachine — useRef lazy
  // init) so listing it in deps is safe and honest.
  useEffect(() => {
    // react-doctor-disable-next-line react-doctor/no-event-handler -- effect-driven action from async URL-derived initialGameId, not a DOM event
    if (initialGameId) {
      actions.selectGame(initialGameId);
    }
  }, [initialGameId, actions]);

  // For instant games: when entering playing phase, resolve immediately.
  // state.phase + gameId + stable `actions` are the genuine deps.
  const gameIdInPlaying = state.phase === 'playing' ? state.gameId : null;

  useEffect(() => {
    if (
      state.phase === 'playing' &&
      (gameIdInPlaying === 'coin-flip' ||
        gameIdInPlaying === 'dice' ||
        gameIdInPlaying === 'higher-lower')
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- phase-transition reset (animationDone); side-effect that cannot run at render time; non-looping
      setAnimationDone(false);
      actions.resolveInstantGame();
    }
  }, [state.phase, gameIdInPlaying, actions]);

  // Reset animation flag when entering a new game. The body only reads
  // state.phase, so that is the only legitimate reactive dependency. (Game
  // transitions always route through choosing/result before re-entering
  // playing, so phase change is sufficient.)
  useEffect(() => {
    if (state.phase === 'playing') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- phase-transition reset on phase==='playing'; intentional, non-looping
      setAnimationDone(false);
    }
  }, [state.phase]);

  // Focus result heading when entering result phase. Refs are exempt from
  // dependency arrays per React's rules — only state.phase and animationDone
  // are listed because they are the actual reactive triggers.
  // react-doctor-disable-next-line react-doctor/no-effect-chain -- animationDone is the chain link; focus management after async phase transition requires both conditions; cannot collapse into a single effect without losing the animation sequencing
  useEffect(() => {
    // react-doctor-disable-next-line react-doctor/no-event-handler -- focus management after async phase transition; target not in DOM at trigger time
    if (state.phase === 'result' && animationDone) {
      resultHeadingRef.current?.focus();
    }
  }, [state.phase, animationDone]);

  // Focus choosing heading on restart — skips initial mount to avoid
  // stealing focus on page load (only fires on transitions back to choosing).
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (state.phase === 'choosing') {
      choosingHeadingRef.current?.focus();
    }
  }, [state.phase]);

  function handleGameSelect(gameId: PracticeGameId) {
    actions.selectGame(gameId);
  }

  function handleInteractiveGameOver(result: PracticeResult) {
    actions.gameOver(result);
  }

  function handleAnimationComplete() {
    setAnimationDone(true);
  }

  function handleRestart() {
    setAnimationDone(false);
    actions.restart();
  }

  function renderResultOrAnimation() {
    if (state.phase !== 'result') return null;
    const { result, gameId } = state;

    // For instant games, show animation first
    const needsAnimation =
      !animationDone && (gameId === 'coin-flip' || gameId === 'dice' || gameId === 'higher-lower');

    if (needsAnimation) {
      // Build a GameResult-compatible object from PracticeResult
      // Instant games set playerResult / opponentResult as the display values
      const gameResult: GameResult = {
        winnerId: result.outcome === 'win' ? PLAYER_ADDRESS : BOT_ADDRESS,
        loserId: result.outcome === 'win' ? BOT_ADDRESS : PLAYER_ADDRESS,
        winnerDisplay: result.outcome === 'win' ? result.playerResult : result.opponentResult,
        loserDisplay: result.outcome === 'win' ? result.opponentResult : result.playerResult,
        isTie: result.outcome === 'draw',
      };

      return (
        <PracticeInstantAnimation
          gameId={gameId}
          result={gameResult}
          onComplete={handleAnimationComplete}
        />
      );
    }

    return (
      <PracticeResultState
        result={result}
        headingRef={resultHeadingRef}
        onRestart={handleRestart}
        // react-doctor-disable-next-line react-doctor/react-compiler-destructure-method -- inline arrow in prop; router.push is stable (Next.js App Router); destructuring `push` would require an extra variable scope for a single call site
        onExit={() => router.push('/lobby')}
      />
    );
  }

  function renderConfigPanel() {
    const isChoosable = state.phase === 'choosing';

    return (
      <div className="flex flex-col gap-4">
        <h2 className="font-display text-[16px] font-semibold text-foreground">
          Configura tu práctica
        </h2>

        {isChoosable ? (
          <>
            {/* JUEGO — segmented control (frame 12) */}
            <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
              JUEGO
            </span>
            <div
              className="flex rounded-sm border border-line bg-background p-[3px]"
              role="tablist"
              aria-label="Seleccionar juego"
            >
              {GAME_LIST.map(({ id, label }) => {
                const active = 'gameId' in state && state.gameId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => actions.selectGame(id)}
                    role="tab"
                    aria-selected={active}
                    className={cn(
                      'flex flex-1 items-center justify-center rounded-sm px-2 py-2 text-[12px] font-medium',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:rounded-sm',
                      'transition-colors',
                      active
                        ? 'bg-elevated text-foreground'
                        : 'text-text-secondary hover:text-foreground',
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* DIFICULTAD DEL BOT — 3 toggles (frame 12) */}
            <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
              DIFICULTAD DEL BOT
            </span>
            <div className="flex gap-2">
              {[
                { value: 'easy' as const, label: 'Fácil', elo: 900 },
                { value: 'medium' as const, label: 'Medio', elo: 1_400 },
                { value: 'hard' as const, label: 'Difícil', elo: 1_900 },
              ].map(({ value, label, elo }) => {
                const active = difficulty === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setDifficulty(value)}
                    className={cn(
                      'flex flex-1 flex-col items-center rounded-sm border px-2 py-2 text-center',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:rounded-sm',
                      'transition-colors',
                      active
                        ? 'border-brand bg-elevated text-foreground'
                        : 'border-line bg-background text-text-secondary hover:text-foreground',
                    )}
                  >
                    <span className="text-[12px] font-medium">{label}</span>
                    <span className="font-mono text-[10px] tabular-nums">ELO {elo}</span>
                  </button>
                );
              })}
            </div>

            {/* RENDIMIENTO CONTRA ESTE BOT */}
            <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
              RENDIMIENTO CONTRA ESTE BOT
            </span>
            <div className="flex flex-col gap-2 border-b border-line pb-2">
              <div className="flex justify-between text-[11px] text-text-secondary">
                <span>Partidas</span>
                <span className="font-mono tabular-nums">34</span>
              </div>
              <div className="flex justify-between text-[11px] text-text-secondary">
                <span>Ganadas</span>
                <span className="font-mono tabular-nums">
                  14 <span className="text-text-muted">(41%)</span>
                </span>
              </div>
              <div className="flex justify-between text-[11px] text-text-secondary">
                <span>Racha actual</span>
                <span className="font-mono tabular-nums text-win">+2</span>
              </div>
            </div>

            {/* Start button */}
            <button
              type="button"
              onClick={() => actions.selectGame(GAME_LIST[0].id)}
              className={cn(
                'h-11 w-full rounded-sm font-body text-[13px] font-semibold text-brand-ink transition-colors',
                'bg-brand hover:bg-brand/90',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
              )}
            >
              Empezar práctica
            </button>

            <p className="font-body text-[9.5px] text-text-muted">
              Sin bote, sin comisión, sin historial. El bot no recibe asistencia externa.
            </p>
          </>
        ) : (
          <div className="flex flex-col items-center gap-3 pt-8 text-center">
            <p className="font-body text-[12px] text-text-muted">Juega para calentar.</p>
            <button
              type="button"
              onClick={handleRestart}
              className="text-xs text-text-secondary hover:text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Volver a elegir juego
            </button>
          </div>
        )}
      </div>
    );
  }

  /** Determine the game label for the board preview badge. */
  function previewGameLabel(): string {
    const game = 'gameId' in state ? (state as { gameId: PracticeGameId }).gameId : undefined;
    if (game === 'chess' || game === 'pong') return 'AJEDREZ';
    if (game === 'dice') return 'DADOS';
    if (game === 'coin-flip') return 'CARA O CRUZ';
    return '';
  }

  return (
    <div className="flex min-h-[100dvh] flex-col" aria-live="polite" aria-atomic="false">
      {/* Persistent badge — visible in all phases */}
      <PracticeContextPill className="self-center" />

      {/* Row — frame 12: two panels side by side */}
      <div className="flex flex-1 w-full gap-4 p-6.5 pl-16 pr-16 pb-10 items-start">
        {/* Preview panel — fixed width, board preview + game content */}
        <section
          aria-label="Vista previa"
          className="flex w-[780px] flex-col gap-4 rounded-xl bg-background-surface border-border p-6"
        >
          {/* Board preview — always present in choosing phase (frame 12) */}
          {state.phase === 'choosing' && (
            <>
              <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
                Tablero de práctica · sin reloj
              </span>
              <ChessBoardPreview gameLabel={previewGameLabel()} />
              <div className="flex justify-between px-1">
                <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
                  Tablero de práctica · sin reloj
                </span>
                <span className="font-body text-[10px] text-text-muted">Blancas juegan</span>
              </div>
            </>
          )}

          {/* Phase content — AnimatePresence enables smooth phase transitions */}
          <AnimatePresence mode="wait">
            {state.phase === 'choosing' && (
              <div key="choosing" className="w-full">
                <PracticeChoosingState
                  onSelect={handleGameSelect}
                  headingRef={choosingHeadingRef}
                />
              </div>
            )}

            {state.phase === 'playing' && (
              <div key={`playing-${state.gameId}`} className="w-full">
                {state.gameId === 'chess' ? (
                  <PracticeChessGame onGameOver={handleInteractiveGameOver} />
                ) : state.gameId === 'pong' ? (
                  <PracticePongGame onGameOver={handleInteractiveGameOver} />
                ) : (
                  // Instant games: state has already transitioned to 'result' by the time
                  // we re-render (resolveInstantGame dispatches synchronously via useReducer).
                  // This branch renders a loading placeholder if the reducer hasn't processed yet.
                  <div className="flex items-center justify-center py-16">
                    <span className="text-sm text-text-muted">Resolviendo…</span>
                  </div>
                )}
              </div>
            )}

            {state.phase === 'result' && (
              <div key={`result-${animationDone ? 'screen' : 'anim'}`} className="w-full">
                {renderResultOrAnimation()}
              </div>
            )}
          </AnimatePresence>
        </section>

        {/* Config panel — fill remaining width, settings/goals live here */}
        <section
          aria-label="Configuración"
          className="flex flex-1 flex-col gap-4 rounded-xl bg-background-surface border-border p-6"
        >
          {renderConfigPanel()}
        </section>
      </div>

      {/* Bottom Strip — three facts with check icons */}
      <div className="pl-16 pr-16 pb-6.5">
        <PracticeBottomStrip />
      </div>
    </div>
  );
}
