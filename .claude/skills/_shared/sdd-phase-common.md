# SDD Phase Common Rules — CryptoDuels

## All SDD sub-agents MUST:

1. **Check Engram first** for prior context: `mem_search("sdd/{change-name}/")`
2. **Load relevant skills** from the skill registry before starting work
3. **Save artifacts to Engram** using the naming convention in `engram-convention.md`
4. **Return a summary** to the orchestrator (not the full artifact)
5. **Save discoveries** via `mem_save` with appropriate `topic_key`

## Project Context

- **Stack**: Solidity 0.8.28 (Ronin) + Next.js 16 + Node.js worker + WebSocket
- **Monorepo**: Turborepo (contracts/, apps/web/, apps/worker/, packages/shared/)
- **Blockchain**: Ronin (Chain ID 2020), USDC (6 decimals), VRF nativo
- **Terminology**: NEVER "bet/gamble/wager" — ALWAYS "duel/challenge/entry fee/prize pool"

## Quality Standards

- Max 400 lines per file
- Code in English, UI in Spanish
- Custom errors only in Solidity (no require strings)
- Checks-effects-interactions pattern
- TDD: test fails first, then implement
- Bug fix: test that reproduces the bug FIRST
