/**
 * SettleReportPanel — Won/Lost/Dispute report UI on the skill-duel end screen
 * (odd/tasks/permissionless-settlement.md, T4).
 *
 * Real `WsContext.Provider` via `wsWrapper` (house test seam — no provider
 * mocking); the panel under test runs its real subscribe/send path. Server
 * frames are injected through the captured subscriber.
 */
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettleReportPanel } from '@/duels/ui/SettleReportPanel';
import { wsWrapper } from '@/test/ws-context';

const DUEL_ID = '123';
const OTHER_DUEL_ID = '999';

function renderPanel() {
  const listeners: Array<(msg: ServerMessage) => void> = [];
  const sendSpy = vi.fn();
  const wrapper = wsWrapper({
    activeDuelId: DUEL_ID,
    send: sendSpy,
    subscribe: (listener: (msg: ServerMessage) => void) => {
      listeners.push(listener);
      return () => {};
    },
  });
  const view = render(<SettleReportPanel duelId={DUEL_ID} />, { wrapper });
  const emit = (msg: ServerMessage): void => {
    act(() => {
      for (const listener of listeners) listener(msg);
    });
  };
  return { emit, sendSpy, view };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('SRP — report actions on an ACTIVE skill-duel end state', () => {
  it('SRP.1 — shows the three actions Gané / Perdí / Disputar while unresolved', () => {
    renderPanel();
    expect(screen.getByRole('button', { name: 'Gané' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Perdí' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Disputar' })).toBeEnabled();
  });

  it('SRP.2 — consensus changes are announced through an aria-live region', () => {
    renderPanel();
    const liveRegion = document.querySelector('[aria-live="polite"]');
    expect(liveRegion).toContainElement(screen.getByRole('heading', { name: '¿Quién ganó?' }));
  });
});

describe('SRP — sending settle:report with the chosen outcome', () => {
  it('SRP.3 — Gané sends settle:report outcome `won` for the active duel', async () => {
    const { sendSpy } = renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Gané' }));
    expect(sendSpy).toHaveBeenCalledWith({
      type: 'settle:report',
      payload: { duelId: DUEL_ID, outcome: 'won' },
    });
  });

  it('SRP.4 — Perdí sends settle:report outcome `lost`', async () => {
    const { sendSpy } = renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Perdí' }));
    expect(sendSpy).toHaveBeenCalledWith({
      type: 'settle:report',
      payload: { duelId: DUEL_ID, outcome: 'lost' },
    });
  });

  it('SRP.5 — Disputar sends settle:report outcome `dispute` (the void request)', async () => {
    const { sendSpy } = renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Disputar' }));
    expect(sendSpy).toHaveBeenCalledWith({
      type: 'settle:report',
      payload: { duelId: DUEL_ID, outcome: 'dispute' },
    });
  });
});

describe('SRP — consensus states (first-tap-locks)', () => {
  it('SRP.6 — own first report: consensus `proposed` locks the choice, Disputar stays', async () => {
    const { emit } = renderPanel();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Gané' }));
    emit({ type: 'settle:consensus', payload: { duelId: DUEL_ID, state: 'proposed' } });
    expect(screen.getByText('Tu elección está bloqueada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gané' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Perdí' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Disputar' })).toBeEnabled();
  });

  it('SRP.7 — consensus `proposed` without own report prompts confirm or dispute', () => {
    const { emit } = renderPanel();
    emit({
      type: 'settle:consensus',
      payload: { duelId: DUEL_ID, state: 'proposed', proposedBy: 'p1', winner: 'p1' },
    });
    expect(screen.getByText('Tu oponente ha marcado el resultado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gané' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Perdí' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Disputar' })).toBeEnabled();
  });

  it('SRP.8 — consensus `agreed` renders the settling message and no actions', () => {
    const { emit } = renderPanel();
    emit({
      type: 'settle:consensus',
      payload: { duelId: DUEL_ID, state: 'agreed', winner: 'p1' },
    });
    expect(screen.getByText('Resultado acordado')).toBeInTheDocument();
    expect(screen.getByText(/liquidándose en cadena/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('SRP.9 — consensus `disagreed` renders the void/refund message', () => {
    const { emit } = renderPanel();
    emit({ type: 'settle:consensus', payload: { duelId: DUEL_ID, state: 'disagreed' } });
    expect(screen.getByText('Sin acuerdo')).toBeInTheDocument();
    expect(screen.getByText(/se anula/)).toBeInTheDocument();
    expect(screen.getByText(/sin comisión/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('SRP.10 — `duel:force_cancelled` reason `dispute` renders the terminal refund message', () => {
    const { emit } = renderPanel();
    emit({ type: 'duel:force_cancelled', payload: { duelId: DUEL_ID, reason: 'dispute' } });
    expect(screen.getByText('Duelo anulado por disputa')).toBeInTheDocument();
    expect(screen.getByText(/se devuelven en su totalidad/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('SRP.11 — `duel:force_cancelled` for another reason steps aside (panel unmounts)', () => {
    const { emit } = renderPanel();
    emit({ type: 'duel:force_cancelled', payload: { duelId: DUEL_ID, reason: 'emergency' } });
    expect(screen.queryByText('¿Quién ganó?')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disputar' })).not.toBeInTheDocument();
  });

  it('SRP.12 — consensus `reset` reopens the report actions', async () => {
    const { emit } = renderPanel();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Gané' }));
    emit({ type: 'settle:consensus', payload: { duelId: DUEL_ID, state: 'proposed' } });
    expect(screen.getByRole('button', { name: 'Gané' })).toBeDisabled();
    emit({ type: 'settle:consensus', payload: { duelId: DUEL_ID, state: 'reset' } });
    expect(screen.getByText('Consenso reiniciado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gané' })).toBeEnabled();
  });

  it('SRP.13 — frames for another duelId are ignored (stale/replayed guard)', () => {
    const { emit } = renderPanel();
    emit({ type: 'settle:consensus', payload: { duelId: OTHER_DUEL_ID, state: 'agreed' } });
    expect(screen.getByRole('heading', { name: '¿Quién ganó?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gané' })).toBeEnabled();
    emit({
      type: 'duel:force_cancelled',
      payload: { duelId: OTHER_DUEL_ID, reason: 'emergency' },
    });
    expect(screen.getByRole('heading', { name: '¿Quién ganó?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gané' })).toBeEnabled();
  });
});

describe('SRP — actionable error codes (4045–4047)', () => {
  it('SRP.14 — 4045 SETTLE_PROPOSAL_LOCKED: locked message, Disputar stays actionable', () => {
    const { emit } = renderPanel();
    emit({ type: 'error', payload: { code: 4045 } });
    expect(screen.getByText(/ya marcaste un resultado/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gané' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Perdí' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Disputar' })).toBeEnabled();
  });

  it('SRP.15 — 4046 SETTLE_CONSENSUS_FINAL: final message, no actions', () => {
    const { emit } = renderPanel();
    emit({ type: 'error', payload: { code: 4046 } });
    expect(screen.getByText(/ya terminó/i)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('SRP.16 — 4047 SETTLE_NOT_SKILL_DUEL: non-skill-duel message, no actions', () => {
    const { emit } = renderPanel();
    emit({ type: 'error', payload: { code: 4047 } });
    expect(screen.getByText(/no admite reportes manuales/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

// ── R3: unknown error codes render the retryable message (no filter here) ──

describe('unknown error codes reach the panel (R2/R3 no-silence contract)', () => {
  it('SRP.17 — 4040 DUEL_NOT_FOUND renders the retry message and keeps actions enabled', async () => {
    const { emit } = renderPanel();
    emit({ type: 'error', payload: { code: WsErrorCode.DUEL_NOT_FOUND } });
    expect(await screen.findByText(/No se pudo procesar tu reporte/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gané' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Perdí' })).toBeEnabled();
  });
});
