# Cashier Quick Wins C1-C3 — ODD task

Header: small web UX features, director-authorized 2026-11-22. Implements the
three most actionable checklist items from
`odd/rea-intelligence/duel-payments/cashier-ux-and-regulatory.md` (benchmark:
Skillz 10-K FY25, CoinPoker, ClubWPT policies). Frontend-only (apps/web).

## Specs

S1 (director, verbatim): "Quick wins de cashier C1-C3 — pequeños, aislados,
cualquier día."

S2 (checklist source, binding):
- C1: pre-withdraw method/fee/time table on WithdrawPage.tsx — today the ~6s
  SLA shows but no fee/network disclosure at payout time.
- C2: deposit crediting rule declared on DepositPage ("balance updates when
  confirmed on network") — wording must match the worker's ACTUAL
  confirmation count (to be read from the deposit-machine/events code, not
  invented).
- C3: error-state retry UX — deposit/withdraw machines have an error state
  with no cause + retry action shown (CoinPoker's "busy network" pattern).

## Boundary conditions

- No state-machine logic changes: these are presentation/UX additions; the
  deposit and withdraw state machines stay untouched.
- React Compiler rules (no useMemo/useCallback), token-based styling (zero
  hex literals), `min-h-[100dvh]` — house frontend invariants apply.
- C2's confirmation count must be sourced from worker code (grep
  deposit-machine / events listener) and cited in the PR text; if the count
  is configurable, show the honest generic wording and note it.

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| T1 | S2-C1 | Worker: fee/method/time table on WithdrawPage | feat branch |
| T2 | S2-C2 | Worker: deposit crediting wording on DepositPage (count sourced from worker code) | feat branch |
| T3 | S2-C3 | Worker: error cause + retry action in deposit/withdraw error states | feat branch |

## Log

L1 (2026-11-22, director): "procede con lo que queda: 3. Quick wins de
cashier C1-C3 — pequeños, aislados, cualquier día."

L2 (2026-11-22, execution): T1-T3 done by worker mwrrxfs5-6, committed as
0b848bddd. RED: 6 failing tests; GREEN: 66/66 targeted, wallet 425/425,
shared/ui 148/148, GGA review PASSED. C2 confirmation count sourced:
DEFAULT_CONFIRMATION_MARGIN = 2 (events/listener-recovery-strategy.ts:18).
