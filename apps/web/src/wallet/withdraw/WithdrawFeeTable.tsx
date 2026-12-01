/**
 * Pre-withdraw disclosure table (cashier C1, from the cashier-ux benchmark):
 * method / fee / network / time, visible BEFORE the CTA. The fee row is
 * honest about scope: the vault fee is charged at duel time per tier — the
 * withdraw itself has no fee, only network gas.
 *
 * Fee range comes from the shared TIERS constants — the same source the
 * lobby and the tier-parity gate use (no new on-chain call).
 */
import { TIERS } from '@cryptoduels/shared/constants/tiers';

const MIN_FEE_PCT = Math.min(...TIERS.map((t) => t.feeBps)) / 100;
const MAX_FEE_PCT = Math.max(...TIERS.map((t) => t.feeBps)) / 100;

const CELL_LABEL = 'py-2 pr-4 text-left font-body text-[11px] font-medium text-text-dimmed';
const CELL_VALUE = 'py-2 text-right font-body text-[12px] text-text-secondary';

export function WithdrawFeeTable() {
  return (
    <table className="w-full border-collapse">
      <caption className="sr-only">Condiciones del retiro</caption>
      <tbody>
        <tr className="border-b border-border-subtle">
          <th scope="row" className={CELL_LABEL}>
            Método
          </th>
          <td className={CELL_VALUE}>USDC (on-chain)</td>
        </tr>
        <tr className="border-b border-border-subtle">
          <th scope="row" className={CELL_LABEL}>
            Fee
          </th>
          <td className={CELL_VALUE}>
            {`${MIN_FEE_PCT}–${MAX_FEE_PCT} % por duelo según tier · el retiro no tiene fee (solo gas en RON)`}
          </td>
        </tr>
        <tr className="border-b border-border-subtle">
          <th scope="row" className={CELL_LABEL}>
            Red
          </th>
          <td className={CELL_VALUE}>Ronin</td>
        </tr>
        <tr>
          <th scope="row" className={CELL_LABEL}>
            Tiempo
          </th>
          <td className={CELL_VALUE}>~6 s on-chain</td>
        </tr>
      </tbody>
    </table>
  );
}
