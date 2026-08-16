---
name: usdc-erc20-approval-flows
description: ERC-20 USDC approval patterns for CryptoDuels — exact approval (NEVER unlimited), 2-step approve+deposit flow, parseEventLogs on-chain event verification (Approval+Deposited), useSimulateContract pre-validation, allowance checks, revocation, BigInt/parseUnits, Wagmi v2 + viem 2.55.x. CCIP Bridged Ronin USDC has no permit/Permit2/EIP-3009 — classic approve only. See references/approval-alternatives.md for Permit2/ERC-7674/EIP-7702/EIP-5792, front-running mitigation, roadmap. Trigger: cuando trabajes con aprobacion USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
---

