# Troubleshooting the self-driving loop (moved out of SKILL.md)

One line per failure mode. Read the symptom, apply the fix, do not conclude "broken install" before checking the Preconditions table in `SKILL.md`.

- **"Browser not launched. Call launch first."**: Stale session from a previous run — run `agent-browser close 2>/dev/null` then retry the `--headed open` command
- **Toolbar not found on page**: either the route is outside `(interactive)` (`/privacy`, `not-found`, `~offline` — no toolbar by design), the server is a production build, or `NEXT_PUBLIC_E2E=true`. Check the Preconditions table before concluding the install is broken.
- **No dialog after clicking**: toolbar collapsed — re-expand with the state-aware eval (check `button[aria-label=Exit]` first), retry
- **Dialog opens but no refs in the snapshot**: shadow DOM coverage — use the rect + coordinate-click fallback from the Shadow DOM section
- **Wrong element targeted**: Click Cancel, scroll to intended element, retry with correct coordinates
- **Add button stays disabled**: Text wasn't filled — re-snapshot and fill the textbox
- **Page navigated**: "Block page interactions" is off — enable via toolbar settings
- **Annotation count didn't increase**: Submission failed — dialog may still be open, re-snapshot and check
- **Interrupted mid-run (Ctrl+C)**: The browser stays open with whatever state it was in. Run `agent-browser close` to clean up before starting a new session

