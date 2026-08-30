# Postmortem: <short incident name>

Date: <YYYY-MM-DD> · Author: <name> · Reviewers: <names> · Status: DRAFT → SHIPPED
Severity: SEV1/SEV2 · Detection: alert / user report / own observation
Fund impact: <USDC amount or "none"> · Duel impact: <count cancelled/affected>

## Summary

<2–4 sentences for a person who was not there. What happened, who was
affected, how it was resolved. No blame, no euphemisms.>

## Impact

| Dimension | Number |
|---|---|
| Player funds locked / lost / mis-paid | <amount USDC> |
| Duels affected | <count> |
| Duration (start → fully mitigated) | <hh:mm> |
| RGPD classification (personal-data breach?) | <yes → 72h duty triggered at <time> / no> |
| CRA classification (actively exploited vuln?) | <yes → ENISA clocks started at <time> / no> |

Classifications feed `docs/compliance.md` R5/C5. If either is "yes", the
regulatory clock starts at detection, not at this document's creation.

## Timeline (UTC)

| Time | Event | Source |
|---|---|---|
| <ts> | <what was observed — log line, alert, tx> | <link to log/tx hash/PR> |

Include: first alert, first human action, mitigation applied, verification
run, all-clear.

## Root cause

<The mechanism, not the moment. "Why" at least three levels deep — stop when
the answer is a thing we could have changed. Reference code by path.>

## What went well / What went badly

- ✅ <detection speed, guard that held, doc that saved the day>
- ❌ <missing alert, stale doc, improvised action>

## Action items

| # | Action | Type | Owner | Due | Linked issue/PR |
|---|---|---|---|---|---|
| 1 | <concrete, testable change> | fix / test / doc / process | <name> | <date> | <link> |

Every fund-touching incident requires at least one invariant or test action
(`contract-invariant-testing`, hooks-bridge tests) — "be more careful" is not
an action item.

## Update other documents

- [ ] `docs/security/threat-model.md` — new/changed threat or gap row?
- [ ] `docs/compliance.md` — classification/status change?
- [ ] `docs/PRE-MAINNET-CHECKLIST.md` — gap exposed, row updated?
- [ ] Relevant runbook updated from this event (fix stale steps while the
      pain is fresh).
