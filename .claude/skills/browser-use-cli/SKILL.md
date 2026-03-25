---
name: browser-use-cli
description: >-
  browser-use CLI for ad-hoc browser automation, dev server verification, and
  visual QA during development. Covers open/state/click/input/screenshot/eval
  commands, session management, Chrome profile usage (MetaMask), Windows
  encoding gotcha, and CryptoDuels-specific QA flows (wallet connect, deposit,
  game animations). Triggers on browser-use, bu, browser automation, dev server
  check, visual QA, screenshot, browser test.
trigger: "when running browser-use or bu CLI commands, verifying dev server visually, taking QA screenshots, or automating browser interactions during development"
scope: root
auto_invoke:
  - "Running browser-use or bu CLI commands"
  - "Visual verification of dev server after npm run dev"
  - "QA screenshot of wallet connect or deposit flow"
  - "Checking game animations (CoinFlip, Dice, HigherLower)"
  - "Browser automation for responsive layout testing"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  bashPattern:
    - "browser-use"
    - "bu "
    - "browseruse"
    - "browser open"
    - "browser state"
    - "browser screenshot"
  priority: 75
---

## Context Economy

> **Lazy-load rule**: This skill is self-contained. No sub-files to load.
> Read only when browser-use CLI usage is needed — not on every task.

# browser-use CLI — CryptoDuels Dev Automation

browser-use is ALREADY INSTALLED (`uv tool install browser-use[cli]`).
Aliases: `bu`, `browser-use`, `browser`, `browseruse`.

---

## 1. Quick Reference

| Command | Purpose |
|---|---|
| `bu open <url>` | Navigate to URL, start session |
| `bu back` | Go back in browser history |
| `bu state` | List all interactive elements with indices — **run before every interaction** |
| `bu click <index>` | Click element by index |
| `bu input <index> "text"` | Type into input field by index |
| `bu select <index> "value"` | Select dropdown option by index |
| `bu upload <index> <path>` | Upload file to file input element |
| `bu screenshot [path]` | Take screenshot; specify path or output is base64 |
| `bu eval "js"` | Execute JavaScript in page context |
| `bu sessions` | List active sessions |
| `bu close` | Close current session |
| `bu close --all` | Close all sessions |

**Windows prefix — ALWAYS required**:

```bash
PYTHONIOENCODING=utf-8 bu open http://localhost:3000
PYTHONIOENCODING=utf-8 bu state
PYTHONIOENCODING=utf-8 bu screenshot dev-check.png
```

---

## 2. Workflow: Dev Server Verification

After `npm run dev`, confirm the app loads correctly before deeper work:

```bash
PYTHONIOENCODING=utf-8 bu open http://localhost:3000 --headed
PYTHONIOENCODING=utf-8 bu state                          # verify elements loaded
PYTHONIOENCODING=utf-8 bu screenshot dev-check.png       # visual confirmation
PYTHONIOENCODING=utf-8 bu close
```

Check for: page title, wallet connect button, navigation links, no blank screen.

---

## 3. Workflow: Web3 Flow Testing

Test wallet connect, USDC deposit, and duel entry flows with a real Chrome profile
that has MetaMask installed:

```bash
# Open with real Chrome + MetaMask extension
PYTHONIOENCODING=utf-8 bu open http://localhost:3000 --headed --profile "Default"

# Inspect what's on screen
PYTHONIOENCODING=utf-8 bu state

# Click wallet connect button (use index from state output)
PYTHONIOENCODING=utf-8 bu click <wallet-connect-button-index>

# Capture state after modal opens
PYTHONIOENCODING=utf-8 bu state

# Screenshot for review
PYTHONIOENCODING=utf-8 bu screenshot wallet-flow.png

PYTHONIOENCODING=utf-8 bu close
```

---

## 4. Interaction Pattern — Always state → index → action

**NEVER guess an index.** Indices change after every navigation or DOM update.

```
1. bu state          → shows numbered list of all interactive elements
2. identify index    → find the button/input you need
3. bu click N        → click it
4. bu state          → refresh indices if page changed
5. bu input N "val"  → type if needed
```

Example state output:
```
[0] BUTTON "Conectar Wallet"
[1] LINK   "Lobby"
[2] LINK   "Historial"
[3] INPUT  "Buscar"
```

After clicking `[0]`, run `bu state` again — the modal adds new indices.

---

## 5. Session Management

The browser-use daemon persists between commands (~50ms latency per command after startup).

```bash
# Named sessions for parallel workflows
PYTHONIOENCODING=utf-8 bu open http://localhost:3000 --session lobby
PYTHONIOENCODING=utf-8 bu open http://localhost:3000 --session deposit

# List active sessions
PYTHONIOENCODING=utf-8 bu sessions

# Close specific session
PYTHONIOENCODING=utf-8 bu close --session lobby

# Close everything
PYTHONIOENCODING=utf-8 bu close --all
```

Use `--session NAME` when testing multiple flows in parallel (e.g., two players in a duel).

---

## 6. Flags Reference

| Flag | Purpose |
|---|---|
| `--headed` | Show browser window (required for visual QA, MetaMask popups) |
| `--browser chromium` | Use headless Chromium (default) |
| `--browser real` | Use real Chrome install (combine with `--profile`) |
| `--browser remote` | Connect to cloud/remote browser |
| `--profile "Default"` | Use real Chrome profile with extensions (MetaMask, Ronin Wallet) |
| `--connect` | Auto-discover running Chrome via CDP |
| `--cdp-url <url>` | Connect via Chrome DevTools Protocol URL (HTTP or WebSocket CDP URL) |
| `--session NAME` | Named session for parallel browser instances |
| `--json` | JSON output for scripting / parsing results |
| `--full` | Full-page screenshot (captures below the fold) |
| `--mcp` | Run as MCP server via stdin/stdout |

Note: `--profile` and `--connect` are mutually exclusive. CLI uses CDP — Chrome/Chromium only; Firefox and Safari not supported.

---

## 7. When to Use browser-use vs Playwright

| Use Case | Tool |
|---|---|
| Ad-hoc dev server check after `npm run dev` | browser-use |
| Visual QA of a UI change | browser-use |
| Interactive debugging (what does this button do?) | browser-use |
| Quick one-off screenshot | browser-use |
| Automated E2E test with assertions | Playwright |
| CI/CD pipeline test | Playwright |
| Regression test suite | Playwright |
| Load testing / repeated runs | Playwright |

They complement each other: browser-use for human-like exploratory QA,
Playwright for automated, repeatable verification in `e2e/`.

Cross-reference: `qa-visual`, `e2e-testing-patterns`, `frontend-web3`

---

## 8. CryptoDuels Use Cases

**Smoke test after starting dev server:**
```bash
PYTHONIOENCODING=utf-8 bu open http://localhost:3000 --headed
PYTHONIOENCODING=utf-8 bu screenshot smoke-test.png --full
PYTHONIOENCODING=utf-8 bu close
```

**Visual QA of game animations:**
```bash
PYTHONIOENCODING=utf-8 bu open http://localhost:3000/games/coinflip --headed
PYTHONIOENCODING=utf-8 bu state
PYTHONIOENCODING=utf-8 bu screenshot coinflip-idle.png
# trigger the animation via click, then:
PYTHONIOENCODING=utf-8 bu screenshot coinflip-result.png
PYTHONIOENCODING=utf-8 bu close
```

**USDC deposit flow with MetaMask:**
```bash
PYTHONIOENCODING=utf-8 bu open http://localhost:3000 --headed --profile "Default"
PYTHONIOENCODING=utf-8 bu state
PYTHONIOENCODING=utf-8 bu click <connect-wallet-index>
# MetaMask popup appears in browser — approve manually in visible window
PYTHONIOENCODING=utf-8 bu screenshot post-connect.png
PYTHONIOENCODING=utf-8 bu close
```

**Check WebSocket connection state in console:**
```bash
PYTHONIOENCODING=utf-8 bu open http://localhost:3000 --headed
PYTHONIOENCODING=utf-8 bu eval "window.__WS_STATE__ || 'not exposed'"
PYTHONIOENCODING=utf-8 bu eval "performance.getEntriesByType('resource').filter(r => r.name.includes('ws')).length"
PYTHONIOENCODING=utf-8 bu close
```

**Responsive layout check:**
```bash
PYTHONIOENCODING=utf-8 bu open http://localhost:3000 --headed
PYTHONIOENCODING=utf-8 bu eval "window.resizeTo(375, 812)"   # iPhone viewport
PYTHONIOENCODING=utf-8 bu screenshot mobile-view.png
PYTHONIOENCODING=utf-8 bu eval "window.resizeTo(1440, 900)"  # desktop
PYTHONIOENCODING=utf-8 bu screenshot desktop-view.png
PYTHONIOENCODING=utf-8 bu close
```

---

## 9. Windows Gotcha — CRITICAL

browser-use CLI outputs emoji characters in its progress messages.
Windows default encoding (cp1252) cannot represent these characters and crashes with:

```
UnicodeEncodeError: 'charmap' codec can't encode character '\U0001f310' ...
```

**Fix — always prefix every bu command on Windows:**

```bash
PYTHONIOENCODING=utf-8 bu <command>
```

This sets stdout encoding to UTF-8 for the duration of that command.
No permanent fix needed — just prefix every call.

---

## 10. Common Pitfalls

| Pitfall | Fix |
|---|---|
| Click fails with "index not found" | Run `bu state` first — indices reset after navigation |
| `--profile` and `--connect` both set | They are mutually exclusive — use one or the other |
| Screenshot is base64 blob in terminal | Always specify a file path: `bu screenshot output.png` |
| MetaMask popup not appearing | Use `--headed --profile "Default"` so the real Chrome extension loads |
| Session lingers and consumes memory | Always `bu close` or `bu close --all` when done |
| Command hangs waiting for page load | Add `--timeout 10000` (ms) if the dev server is slow to start |
| `bu state` shows 0 elements | Page is still loading — wait 1–2s and retry, or check dev server is running |

---

## 11. Wait / Synchronization

Critical for reliable QA — always wait before screenshot.

```bash
PYTHONIOENCODING=utf-8 bu wait selector ".hero-section"
PYTHONIOENCODING=utf-8 bu wait selector ".hero-section" --timeout 5000
PYTHONIOENCODING=utf-8 bu wait selector ".modal" --state hidden
PYTHONIOENCODING=utf-8 bu wait text "Ganaste"
```

---

## 12. Get / Data Retrieval

Read DOM without screenshots. Useful for verifying balances, game results, form values.

```bash
PYTHONIOENCODING=utf-8 bu get title
PYTHONIOENCODING=utf-8 bu get html --selector ".wallet-balance"
PYTHONIOENCODING=utf-8 bu get text <index>
PYTHONIOENCODING=utf-8 bu get value <index>
PYTHONIOENCODING=utf-8 bu get attributes <index>
PYTHONIOENCODING=utf-8 bu get bbox <index>
```

---

## 13. More Interaction Commands

```bash
PYTHONIOENCODING=utf-8 bu hover <index>
PYTHONIOENCODING=utf-8 bu dblclick <index>
PYTHONIOENCODING=utf-8 bu rightclick <index>
PYTHONIOENCODING=utf-8 bu select <index> "option value"   # select dropdown
PYTHONIOENCODING=utf-8 bu upload <index> /path/to/file    # file input upload
```

---

## 14. Keyboard Commands

Dismiss modals, confirm dialogs, select all text.

```bash
PYTHONIOENCODING=utf-8 bu keys "Enter"
PYTHONIOENCODING=utf-8 bu keys "Escape"
PYTHONIOENCODING=utf-8 bu keys "Control+a"
```

---

## 15. Coordinate Click

When element indices are unreliable (canvas, overlapping elements).

```bash
PYTHONIOENCODING=utf-8 bu click <x> <y>
```

---

## 16. Type (into focused element)

Faster than `input <index>` for already-focused fields.

```bash
PYTHONIOENCODING=utf-8 bu type "text here"
```

---

## 17. Scroll / Back

```bash
PYTHONIOENCODING=utf-8 bu scroll down
PYTHONIOENCODING=utf-8 bu scroll up
PYTHONIOENCODING=utf-8 bu scroll down --amount 500
PYTHONIOENCODING=utf-8 bu back                        # browser history back
```

---

## 18. Tab Management

Essential for MetaMask popup handling (wallet opens new tab on connect).

```bash
PYTHONIOENCODING=utf-8 bu switch <tab-number>    # 0-indexed
PYTHONIOENCODING=utf-8 bu close-tab
PYTHONIOENCODING=utf-8 bu close-tab <tab-number>
```

---

## 19. Cookie Management

Skip wallet reconnection in repeated QA sessions.

```bash
PYTHONIOENCODING=utf-8 bu cookies get
PYTHONIOENCODING=utf-8 bu cookies get --url http://localhost:3000
PYTHONIOENCODING=utf-8 bu cookies set auth_token my_value --domain localhost --secure
PYTHONIOENCODING=utf-8 bu cookies set auth_token my_value --same-site Strict --expires 1735689600
PYTHONIOENCODING=utf-8 bu cookies clear
PYTHONIOENCODING=utf-8 bu cookies export session.json
PYTHONIOENCODING=utf-8 bu cookies import session.json
```

---

## 20. Tunnel (share local dev server)

Share dev server for mobile device testing or cloud browser access.

```bash
PYTHONIOENCODING=utf-8 bu tunnel 3000           # starts Cloudflare tunnel, returns public URL
PYTHONIOENCODING=utf-8 bu tunnel list
PYTHONIOENCODING=utf-8 bu tunnel stop 3000
PYTHONIOENCODING=utf-8 bu tunnel stop --all
```

---

## 21. Python Persistent Session

`browser` object: `browser.url`, `browser.title`, `browser.html`, `browser.goto(url)`, `browser.click(index)`, etc.

```bash
PYTHONIOENCODING=utf-8 bu python "result = browser.title"
PYTHONIOENCODING=utf-8 bu python "print(result)"    # variables persist
PYTHONIOENCODING=utf-8 bu python --vars             # show all defined variables
PYTHONIOENCODING=utf-8 bu python --file script.py
PYTHONIOENCODING=utf-8 bu python --reset            # clear state
```

---

## 22. Setup / Health

```bash
browser-use doctor                       # validate installation
browser-use setup                        # configure (interactive wizard)
browser-use install                      # install Chromium browser
browser-use init                         # interactive template selection
browser-use init --list                  # list available templates
browser-use init --template basic        # generate specific template
browser-use init --output script.py      # specify output file
browser-use init --force                 # overwrite existing files
```

---

## 23. Cloud Browser & Profile Sync

For remote/cloud browser usage and syncing local Chrome profiles to cloud.
See: `references/cloud-profile.md`

---

## 24. Windows Stale Daemon Cleanup

When `bu` hangs or a session gets stuck on Windows:

```bash
wmic process where "name='python.exe' and commandline like '%browser%use%'" get processid
taskkill /PID <pid> /F
```

Then delete stale files:

```bash
rm -f ~/.browser-use/*.sock ~/.browser-use/*.pid
```

---

## 25. Environment Variables

```
BROWSER_USE_SESSION   — default session name
BROWSER_USE_API_KEY   — API key for cloud
BROWSER_USE_HOME      — override config directory
```

Config file: `~/.browser-use/config.json`

---

## 26. CryptoDuels QA Patterns (updated)

### Reliable screenshot with wait

```bash
PYTHONIOENCODING=utf-8 bu open http://localhost:3000 --headed
PYTHONIOENCODING=utf-8 bu wait selector ".hero-section" --timeout 5000
PYTHONIOENCODING=utf-8 bu screenshot --full landing.png
```

### Read wallet balance without screenshot

```bash
PYTHONIOENCODING=utf-8 bu get html --selector ".wallet-balance"
```

### MetaMask tab handling

```bash
PYTHONIOENCODING=utf-8 bu click <connect-btn-index>
PYTHONIOENCODING=utf-8 bu switch 1          # MetaMask popup
PYTHONIOENCODING=utf-8 bu screenshot metamask.png
PYTHONIOENCODING=utf-8 bu switch 0          # back to app
```

### Skip wallet reconnect across sessions

```bash
# Export after connecting:
PYTHONIOENCODING=utf-8 bu cookies export auth.json

# Next session — import instead of reconnecting:
PYTHONIOENCODING=utf-8 bu cookies import auth.json
```
