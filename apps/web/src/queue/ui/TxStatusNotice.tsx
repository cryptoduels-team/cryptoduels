'use client';

import { InfoIcon } from '@phosphor-icons/react';
import { CHAIN_ID } from '@/contracts/addresses';
import { explorerTxUrl } from '@/shared/lib/explorer';
import { TxExplorerLink } from '@/shared/ui/TxExplorerLink';

/**
 * The "Ver transacción" anchor every txHash-carrying notice shares: a link to
 * the wrong network is worse than no link, so the URL comes from the
 * chain-aware explorer helper and there is nothing to render when there is
 * nothing honest to link.
 */
export function TxSentNotice({
  message,
  txHash,
}: {
  readonly message: string | null;
  readonly txHash: `0x${string}` | undefined;
}) {
  const txUrl = txHash !== undefined ? explorerTxUrl(CHAIN_ID, txHash) : undefined;

  return (
    <div
      role="status"
      className="mt-3 flex items-start gap-2 rounded-xl border border-accent/30 bg-accent/10 p-3 text-[13px] text-accent"
    >
      <InfoIcon size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>
        {message}
        {txUrl !== undefined && (
          <>
            {' '}
            <TxExplorerLink txUrl={txUrl} />
          </>
        )}
      </span>
    </div>
  );
}

/** The step machine shared by the queue writes and the create-duel flow. */
type WriteStep = 'idle' | 'signing' | 'pending' | 'failed' | 'sent';

/**
 * The one sent/failed notice block shared by every write site (lobby search,
 * commit card): a "sent" write is not a failure (it links the real hash and
 * offers no retry), a failure shows the mapped error.
 */
export function TxStatusNotice({
  step,
  error,
  txHash,
}: {
  readonly step: WriteStep;
  readonly error: string | null;
  readonly txHash: `0x${string}` | undefined;
}) {
  if (step === 'sent') {
    return <TxSentNotice message={error} txHash={txHash} />;
  }
  if (error) {
    const txUrl = txHash !== undefined ? explorerTxUrl(CHAIN_ID, txHash) : undefined;
    return (
      <div
        role="alert"
        className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-[13px] text-red-400"
      >
        <InfoIcon size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          {error}
          {txUrl !== undefined && (
            <>
              {' '}
              <TxExplorerLink txUrl={txUrl} />
            </>
          )}
        </span>
      </div>
    );
  }
  return null;
}
