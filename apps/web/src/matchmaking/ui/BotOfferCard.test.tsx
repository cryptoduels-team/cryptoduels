/**
 * BotOfferCard — constitution #8 consent UI (T2 web).
 *
 * Rendered only when ws.botOffer is live; sends queue:bot_accepted on accept
 * (single-use offer) and queue:leave + RESET_MATCH on explicit decline. The
 * countdown gates the accept button — at 0 the offer is dead server-side.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { makeWsValue } from '@/test/ws-context';
import type { WsContextValue } from '@/ws/WebSocketProvider';
import { WsContext } from '@/ws/WebSocketProvider';
import { BotOfferCard } from './BotOfferCard';

function wsWrapper(overrides: Partial<WsContextValue>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <WsContext.Provider value={makeWsValue(overrides)}>{children}</WsContext.Provider>;
  };
}

describe('BotOfferCard — constitution #8 consent UI', () => {
  it('renders nothing without a live offer', () => {
    const { container } = render(<BotOfferCard />, { wrapper: wsWrapper({ botOffer: null }) });
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the offer with game name and countdown', () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 30;
    render(<BotOfferCard />, {
      wrapper: wsWrapper({ botOffer: { tier: 1, gameType: 0, expiresAt } }),
    });
    expect(screen.getByRole('dialog', { name: /oferta de duelo contra bot/i })).toBeInTheDocument();
    expect(screen.getByText(/cara o cruz/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /aceptar bot/i })).toBeEnabled();
  });

  it('accept sends queue:bot_accepted exactly once', async () => {
    const send = vi.fn();
    const expiresAt = Math.floor(Date.now() / 1000) + 30;
    render(<BotOfferCard />, {
      wrapper: wsWrapper({ botOffer: { tier: 1, gameType: 3, expiresAt }, send }),
    });
    fireEvent.click(screen.getByRole('button', { name: /aceptar bot/i }));
    await waitFor(() => {
      expect(send).toHaveBeenCalledTimes(1);
      expect(send).toHaveBeenCalledWith({ type: 'queue:bot_accepted' });
    });
  });

  it('decline sends queue:leave and resets the match state', async () => {
    const send = vi.fn();
    const dispatch = vi.fn();
    const expiresAt = Math.floor(Date.now() / 1000) + 30;
    render(<BotOfferCard />, {
      wrapper: wsWrapper({
        botOffer: { tier: 1, gameType: 0, expiresAt },
        send,
        dispatch,
      }),
    });
    fireEvent.click(screen.getByRole('button', { name: /no, salir/i }));
    await waitFor(() => {
      expect(send).toHaveBeenCalledWith({ type: 'queue:leave' });
      expect(dispatch).toHaveBeenCalledWith({ type: 'RESET_MATCH' });
    });
  });
});
