import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CHAIN_ID } from '@/contracts/addresses';
import { explorerTxUrl } from '@/shared/lib/explorer';
import { TxStatusNotice } from './TxStatusNotice';

// Re-homes the QI.5/QI.6 contract (deleted with QueueIdleCard): this block is
// the fund-adjacent status surface shared by the lobby door and the commit
// card. The explorer URL is asserted against the REAL chain-aware helper so
// the test cannot drift from the link contract.

const HASH = '0x1111111111111111111111111111111111111111111111111111111111111111';
const SENT_MESSAGE = 'Transacción enviada: verifica su confirmación en el explorador.';
const FAIL_MESSAGE = 'Transacción cancelada.';

describe('TxStatusNotice — funds-adjacent status contract (QI.5/QI.6 re-homed)', () => {
  it('TXN.1 — sent + txHash: role=status, sent message, chain-exact explorer link', () => {
    render(<TxStatusNotice step="sent" error={SENT_MESSAGE} txHash={HASH} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(SENT_MESSAGE);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', explorerTxUrl(CHAIN_ID, HASH));
  });

  it('TXN.2 — failed + txHash: role=alert, exact error text, same chain-exact link', () => {
    render(<TxStatusNotice step="failed" error={FAIL_MESSAGE} txHash={HASH} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(FAIL_MESSAGE);
    expect(screen.getByRole('link')).toHaveAttribute('href', explorerTxUrl(CHAIN_ID, HASH));
  });

  it('TXN.3 — failed WITHOUT txHash: alert renders, no dishonest link (fail-closed)', () => {
    render(<TxStatusNotice step="failed" error={FAIL_MESSAGE} txHash={undefined} />);
    expect(screen.getByRole('alert')).toHaveTextContent(FAIL_MESSAGE);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('TXN.4 — idle + no error: renders nothing (no role leaks)', () => {
    const { container } = render(<TxStatusNotice step="idle" error={null} txHash={undefined} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('TXN.5 — signing/pending without error: renders nothing yet (in-flight has its own feedback)', () => {
    const { container } = render(<TxStatusNotice step="signing" error={null} txHash={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });
});
