'use client';

import type { SettleOutcome } from '@cryptoduels/shared/schemas/settle-messages';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { useEffect, useReducer } from 'react';
import { normalSettlementRange } from '@/duels/settlement-expectations';
import {
  INITIAL_SETTLE_REPORT_STATE,
  type SettleErrorCode,
  type SettleReportState,
  settleReportReducer,
} from '@/duels/ui/settle-report-reducer';
import { cn } from '@/shared/lib/cn';
import { useWsContext } from '@/ws/WebSocketProvider';

interface SettleReportPanelProps {
  /** On-chain duelId as decimal string (wire format — BigInt never travels as a number). */
  duelId: string;
}

/**
 * Won/Lost/Dispute report UI on the skill-duel end screen
 * (odd/tasks/permissionless-settlement.md, T4; ChainEsport dispute machine +
 * EWIO first-tap-locks UX).
 *
 * The player reports a RELATIVE outcome (`won`/`lost`/`dispute`) — the worker
 * resolves the winner slot server-side. Disagreement is user-visible and voids
 * the duel (full refund, no fee); the authoritative terminal state arrives via
 * the existing `duel:resolved` / `duel:force_cancelled` messages. The parent
 * (SkillDuelContent) only mounts this panel for an ACTIVE production skill
 * duel — mock duels and non-skill games never reach it.
 */
export function SettleReportPanel({ duelId }: SettleReportPanelProps) {
  const { send, subscribe } = useWsContext();
  const [state, dispatch] = useReducer(settleReportReducer, INITIAL_SETTLE_REPORT_STATE);
  const { min, max } = normalSettlementRange();

  useEffect(() => {
    const unsubscribe = subscribe((msg: ServerMessage) => {
      if (msg.type === 'settle:consensus' && msg.payload.duelId === duelId) {
        dispatch({ type: 'consensus', state: msg.payload.state });
        return;
      }
      if (msg.type === 'duel:force_cancelled' && msg.payload.duelId === duelId) {
        // `dispute` = the settlement void (ChainEsport: disagreement ⇒ refund);
        // any other reason belongs to the existing cancel paths — step aside.
        dispatch({
          type: msg.payload.reason === 'dispute' ? 'void_by_dispute' : 'cancelled_external',
        });
        return;
      }
      if (msg.type === 'error') {
        // Never silence an error while this panel is open: in the settlement
        // phase the player's only commands are settle:report/settle:reset, so
        // error frames reaching this duel are settle-related (revisit if that
        // phase gains other commands). The reducer + errorText own the
        // classification: settle-gate codes keep the claim; unknown codes like
        // DUEL_NOT_FOUND/INTERNAL_ERROR surface the retry message and
        // un-claim the report. Filtering to the three settle codes here would
        // swallow 4040/4500 — the silent-dead-buttons failure the reducer fix
        // exists for.
        dispatch({ type: 'error', code: msg.payload.code });
      }
    });
    return unsubscribe;
  }, [subscribe, duelId]);

  function report(outcome: SettleOutcome) {
    // No replayHash from the client: the wire field is optional and the
    // worker's drop ladder owns its absence (T2/T3).
    send({ type: 'settle:report', payload: { duelId, outcome } });
    dispatch({ type: 'reported' });
  }

  if (state.cancelledExternally) return null;

  const wonLostDisabled =
    state.hasReported ||
    state.errorCode === WsErrorCode.SETTLE_PROPOSAL_LOCKED ||
    state.consensus === 'agreed' ||
    state.consensus === 'disagreed';
  const showActions =
    !state.voidedByDispute &&
    state.consensus !== 'agreed' &&
    state.consensus !== 'disagreed' &&
    state.errorCode !== WsErrorCode.SETTLE_CONSENSUS_FINAL &&
    state.errorCode !== WsErrorCode.SETTLE_NOT_SKILL_DUEL;

  const { heading, body } = stateView(state, { min, max });

  return (
    <section
      className="flex w-full max-w-[420px] flex-col items-center gap-4 rounded-2xl bg-surface-elevated px-6 py-8 text-center"
      aria-live="polite"
      aria-atomic="true"
    >
      <h1 className="font-display text-[24px] font-semibold text-foreground">{heading}</h1>
      <p className="font-body text-[14px] leading-relaxed text-text-secondary">{body}</p>

      {state.errorCode !== null && (
        <p className="font-body text-[13px] leading-relaxed text-text-dimmed">
          {errorText(state.errorCode)}
        </p>
      )}

      {showActions && (
        <div className="mt-2 flex w-full flex-col gap-3">
          <ActionButton
            label="Gané"
            disabled={wonLostDisabled}
            onClick={() => report('won')}
            primary
          />
          <ActionButton label="Perdí" disabled={wonLostDisabled} onClick={() => report('lost')} />
          <ActionButton label="Disputar" onClick={() => report('dispute')} />
        </div>
      )}
    </section>
  );
}

/** Heading + body per panel state — one sentence per state, true when shown. */
function stateView(
  state: SettleReportState,
  range: { min: string; max: string },
): { heading: string; body: string } {
  const { min, max } = range;
  if (state.voidedByDispute) {
    return {
      heading: 'Duelo anulado por disputa',
      body: 'Al no haber acuerdo, el duelo se ha anulado: ambos importes se devuelven en su totalidad y sin comisión. El reembolso se procesa en cadena.',
    };
  }
  if (state.errorCode === WsErrorCode.SETTLE_PROPOSAL_LOCKED) {
    return {
      heading: 'Tu elección está bloqueada',
      body: 'Ya no puedes cambiar el resultado marcado. Si no coincide, pulsa «Disputar» para anular el duelo y devolver ambos importes.',
    };
  }
  if (state.consensus === 'agreed') {
    return {
      heading: 'Resultado acordado',
      body: `El resultado está liquidándose en cadena. Normalmente en ${min} – ${max}.`,
    };
  }
  if (state.consensus === 'disagreed') {
    return {
      heading: 'Sin acuerdo',
      body: 'Al no haber acuerdo, el duelo se anula y ambos importes se devolverán en su totalidad, sin comisión. El reembolso se procesa en cadena.',
    };
  }
  if (state.consensus === 'reset') {
    return {
      heading: 'Consenso reiniciado',
      body: 'La propuesta anterior se ha limpiado. Puedes reportar el resultado de nuevo.',
    };
  }
  if (state.consensus === 'proposed' && state.hasReported) {
    return {
      heading: 'Tu elección está bloqueada',
      body: 'Esperando a que tu oponente confirme el resultado.',
    };
  }
  if (state.consensus === 'proposed') {
    return {
      heading: 'Tu oponente ha marcado el resultado',
      body: 'Confírmalo si coincide con lo que veiste, o marca la disputa.',
    };
  }
  return {
    heading: '¿Quién ganó?',
    body: 'Marca el resultado para acordar la liquidación con tu oponente.',
  };
}

function errorText(code: SettleErrorCode): string {
  if (code === WsErrorCode.SETTLE_PROPOSAL_LOCKED) {
    return 'Ya marcaste un resultado y no puedes cambiarlo sin disputar.';
  }
  if (code === WsErrorCode.SETTLE_CONSENSUS_FINAL) {
    return 'Este consenso ya terminó: el duelo está liquidándose o se ha anulado.';
  }
  if (code === WsErrorCode.SETTLE_NOT_SKILL_DUEL) {
    return 'Este tipo de duelo no admite reportes manuales: se liquida automáticamente en cadena.';
  }
  // DUEL_NOT_FOUND (the duel resolved on-chain a moment ago), INTERNAL_ERROR,
  // or any future code: a readable, retryable message — never silence.
  return 'No se pudo procesar tu reporte. Inténtalo de nuevo en unos segundos.';
}

interface ActionButtonProps {
  label: string;
  disabled?: boolean;
  primary?: boolean;
  onClick: () => void;
}

function ActionButton({ label, disabled, primary, onClick }: ActionButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex min-h-11 w-full items-center justify-center rounded-full px-6 py-3 font-display text-[15px] font-semibold transition-colors duration-[var(--motion-interaction)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        primary
          ? 'bg-accent text-accent-foreground hover:bg-accent-hover disabled:opacity-50'
          : 'bg-surface text-foreground hover:text-foreground disabled:opacity-50',
      )}
    >
      {label}
    </button>
  );
}
