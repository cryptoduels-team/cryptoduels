'use client';

import type { Icon } from '@phosphor-icons/react';
import {
  ArrowsDownUpIcon,
  CheckIcon,
  CoinVerticalIcon,
  CrownIcon,
  DiceFiveIcon,
  GameControllerIcon,
} from '@phosphor-icons/react';
import { AnimatePresence } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CoinFlipAnimation } from '@/games/coin-flip/CoinFlipAnimation';
import { DiceAnimation } from '@/games/dice/DiceAnimation';
import { HigherLowerAnimation } from '@/games/higher-lower/HigherLowerAnimation';
import type { GameResult } from '@/games/types';
import { usePracticeMachine } from '@/practice/hooks/usePracticeMachine';
import type { PracticeGameId, PracticeResult } from '@/practice/types';
import { PracticeChessGame } from '@/practice/ui/PracticeChessGame';
import { PracticeContextPill } from '@/practice/ui/PracticeContextPill';
import { PracticePongGame } from '@/practice/ui/PracticePongGame';
import { PracticeResultState } from '@/practice/ui/PracticeResultState';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/button';

interface PracticeContentProps {
  /** Optional: skip the choosing phase and go straight to this game. */
  initialGameId?: PracticeGameId;
}

// ── Game metadata (display only) ─────────────────────────────────────────────

interface GameMeta {
  id: PracticeGameId;
  label: string;
  Icon: Icon;
}

const GAME_LIST: GameMeta[] = [
  { id: 'coin-flip', label: 'Cara o cruz', Icon: CoinVerticalIcon },
  { id: 'dice', label: 'Dado', Icon: DiceFiveIcon },
  { id: 'higher-lower', label: 'Mayor o menor', Icon: ArrowsDownUpIcon },
  { id: 'chess', label: 'Ajedrez', Icon: CrownIcon },
  { id: 'pong', label: 'Pong', Icon: GameControllerIcon },
];

/**
 * Synthetic player address used by instant game animations.
 * Sufficiently long to survive truncateAddress, not a real wallet address.
 */
const PLAYER_ADDRESS = 'practice-player';
/** Synthetic opponent address — paired with PLAYER_ADDRESS for animation IDs. */
const BOT_ADDRESS = 'practice-machine';

// ── Choosing phase ────────────────────────────────────────────────────────────

function PracticeChoosingState({
  onSelect,
  headingRef,
}: {
  onSelect: (gameId: PracticeGameId) => void;
  // React 19's `useRef<T>(null)` returns `RefObject<T | null>` (the
  // initial-value type is preserved in the ref type, unlike React 18 which
  // collapsed it to `RefObject<T>`). Match the caller's type to keep
  // assignment safe without a non-null assertion.
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
}) {
  // The design frame labels this screen with a money word we may not print:
  // this domain forbids monetary vocabulary in production copy. The eyebrow
  // therefore names the promise - practice never touches the ranked record -
  // instead of the asset.
  return (
    <div className="flex flex-col items-center gap-6 py-8 w-full max-w-[480px] mx-auto">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="font-display text-[9.5px] font-semibold uppercase tracking-[0.14em] text-accent">
          Práctica · sin ranked
        </span>
        <h1
          ref={headingRef}
          className="font-display text-3xl font-semibold tracking-tight text-foreground"
          tabIndex={-1}
          id="practice-heading"
        >
          Calienta sin arriesgar.
        </h1>
        <p className="text-sm text-text-secondary">
          El mismo motor, sin bote y sin afectar tu historial competitivo.
        </p>
      </div>

      <ul className="flex flex-col gap-3 w-full" aria-label="Elige un juego">
        {GAME_LIST.map(({ id, label, Icon: GameIcon }) => (
          <li key={id}>
            <Button
              variant="outline"
              onClick={() => onSelect(id)}
              className={cn(
                'w-full h-14 justify-start gap-3 px-5',
                'text-base font-medium text-foreground',
                'hover:bg-surface-elevated',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
              )}
            >
              <GameIcon size={20} weight="light" aria-hidden="true" />
              {label}
            </Button>
          </li>
        ))}
      </ul>

      {/* The frame lists three promises here. Its first one names the asset, which
          this domain may not print, so it states the same thing without it. */}
      <ul className="flex flex-col items-start gap-2" aria-label="Garantías de la práctica">
        {['Sin nada en juego', 'Mismo motor que ranked', 'El bot no usa asistencia externa'].map(
          (promise) => (
            <li
              key={promise}
              className="flex items-center gap-2 font-body text-[12px] text-text-muted"
            >
              <CheckIcon size={12} weight="bold" className="text-success" aria-hidden="true" />
              {promise}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

// ── Playing phase — instant games ─────────────────────────────────────────────

interface InstantAnimationProps {
  gameId: PracticeGameId;
  result: GameResult;
  onComplete: () => void;
}

function InstantGameAnimation({ gameId, result, onComplete }: InstantAnimationProps) {
  switch (gameId) {
    case 'coin-flip':
      return (
        <CoinFlipAnimation result={result} playerAddress={PLAYER_ADDRESS} onComplete={onComplete} />
      );
    case 'dice':
      return (
        <DiceAnimation result={result} playerAddress={PLAYER_ADDRESS} onComplete={onComplete} />
      );
    case 'higher-lower':
      return (
        <HigherLowerAnimation
          result={result}
          playerAddress={PLAYER_ADDRESS}
          onComplete={onComplete}
        />
      );
    default:
      // Should never reach here — instant games are coin-flip, dice, higher-lower
      onComplete();
      return null;
  }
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

  // Determine what to render in the playing phase
  function renderPlayingPhase() {
    if (state.phase !== 'playing') return null;
    const { gameId } = state;

    if (gameId === 'chess') {
      return <PracticeChessGame onGameOver={handleInteractiveGameOver} />;
    }
    if (gameId === 'pong') {
      return <PracticePongGame onGameOver={handleInteractiveGameOver} />;
    }

    // Instant games: state has already transitioned to 'result' by the time
    // we re-render (resolveInstantGame dispatches synchronously via useReducer).
    // This branch renders a loading placeholder if the reducer hasn't processed yet.
    return (
      <div className="flex items-center justify-center py-16">
        <span className="text-sm text-text-muted">Resolviendo…</span>
      </div>
    );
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
        <InstantGameAnimation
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

  return (
    <div
      className="flex flex-col items-center gap-6 px-4 py-8 min-h-[100dvh]"
      aria-live="polite"
      aria-atomic="false"
    >
      {/* Persistent badge — visible in all phases */}
      <PracticeContextPill className="self-center" />

      {/* Phase content — AnimatePresence enables smooth phase transitions */}
      <AnimatePresence mode="wait">
        {state.phase === 'choosing' && (
          <div key="choosing" className="w-full">
            <PracticeChoosingState onSelect={handleGameSelect} headingRef={choosingHeadingRef} />
          </div>
        )}

        {state.phase === 'playing' && (
          <div key={`playing-${state.gameId}`} className="w-full">
            {/* react-doctor-disable-next-line react-doctor/no-render-in-render -- in-component render helper; React Compiler inlines it (no new identity per render); non-money-path practice screen */}
            {renderPlayingPhase()}
          </div>
        )}

        {state.phase === 'result' && (
          <div key={`result-${animationDone ? 'screen' : 'anim'}`} className="w-full">
            {/* react-doctor-disable-next-line react-doctor/no-render-in-render -- in-component render helper; React Compiler inlines it; non-money-path practice screen */}
            {renderResultOrAnimation()}
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
