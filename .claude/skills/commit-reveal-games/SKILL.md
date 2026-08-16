---
name: commit-reveal-games
description: Commit-reveal pattern for CryptoDuels P2P games where players choose (post-MVP). 2-phase on-chain flow: commit hash(choice+salt) → reveal choice+salt → resolve. Covers CommitRevealResolver contract, anti-griefing timeouts, salt security, frontend 2-phase UX, backend WS coordination, and GamePlugin extension. Triggers: commit-reveal, commit reveal, RPS choice, player choice, hidden choice, hash commitment, reveal phase, timeout claim, CommitRevealResolver, multi-phase game. Trigger: cuando implementes juegos con elección del jugador (commit-reveal), NO para VRF-instant
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
  - WebFetch
  - WebSearch
---

