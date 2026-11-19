/**
 * The one "Ver transacción" explorer link, shared by every tx-status notice
 * (queue sent/failed, stuck-duel recovery). Kept in shared/ui because both
 * the queue and the duels layers render it — importing queue UI from duels
 * would drag queue-only modules (and their shared-type imports) into every
 * duels test mock.
 */
export function TxExplorerLink({
  txUrl,
  className = 'underline underline-offset-2',
}: {
  readonly txUrl: string | undefined;
  readonly className?: string;
}) {
  if (txUrl === undefined) return null;
  return (
    <a href={txUrl} target="_blank" rel="noopener noreferrer" className={className}>
      Ver transacción
    </a>
  );
}
