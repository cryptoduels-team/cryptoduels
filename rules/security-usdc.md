# ERC-20 / USDC Approval Security

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- Unlimited approval prompt in UI ("Aprobar ∞" or "cantidad ilimitada") — must show exact USDC amount (BLOCKER)
- Approval not revoked after successful deposit — ``approve(vault, 0)`` recommended
- Approval to change existing non-zero allowance without ``approve(0)`` first (BLOCKER — token-specific revert)
- Spender address not validated against verified ``VAULT_ADDRESS`` constant before ``approve()`` (BLOCKER)
- Permit/EIP-2612 signature requests without clear UI showing spender, amount, deadline
- Permit2 (Uniswap universal approval) used without explicit user warning — single approval grants spending authority for all ERC-20 tokens
- USDC handled as floating point — always BigInt, ``parseUnits``／``formatUnits`` for display
- ``Number()``, ``parseFloat()``, or ``parseInt()`` on USDC-derived values (BLOCKER — precision loss > $16M)
- BigInt math: ``a * (b / c)`` instead of ``(a * b) / c`` (BLOCKER — precision loss)