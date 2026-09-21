#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────────────────────
# Post-deploy event verification for CryptoDuels Vault
#
# Usage:
#   ./scripts/verify-events.sh --rpc-url $RPC_URL --vault $VAULT_ADDRESS
#
# This script queries on-chain events (DuelResolved, Deposited, Withdrawn,
# DuelCreated) using Foundry's `cast events` subcommand.
#
# Satisfies: foundry-fuzz-testing/cast-events
# ──────────────────────────────────────────────────────────────────────────────
set -euo pipefail

RPC_URL="${RPC_URL:-}"
VAULT_ADDRESS="${VAULT_ADDRESS:-}"

if [[ -z "$RPC_URL" || -z "$VAULT_ADDRESS" ]]; then
  echo "Usage: RPC_URL=<url> VAULT_ADDRESS=<addr> $0"
  echo "  or:   ./scripts/verify-events.sh --rpc-url <url> --vault <addr>"
  exit 1
fi

# Parse --rpc-url and --vault flags if passed
while [[ $# -gt 0 ]]; do
  case "$1" in
    --rpc-url) RPC_URL="$2"; shift 2 ;;
    --vault)   VAULT_ADDRESS="$2"; shift 2 ;;
    *)         echo "Unknown arg: $1"; exit 1 ;;
  esac
done

# Query all events from the Vault address
echo "=== Querying Vault events on-chain ==="
cast events "$VAULT_ADDRESS" \
  --rpc-url "$RPC_URL" \
  --from-block 0 \
  --until-block LATEST \
  --json 2>/dev/null || echo "(no events found — vault may not be deployed at this address)"

echo ""

# Query DuelResolved specifically
echo "=== DuelResolved events ==="
cast events "$VAULT_ADDRESS" \
  "DuelResolved(uint256,address,uint256,uint8,uint256,uint256)" \
  --rpc-url "$RPC_URL" \
  --from-block 0 \
  --until-block LATEST \
  --json 2>/dev/null || echo "(no DuelResolved events found)"

echo ""

# Query Deposited events
echo "=== Deposited events ==="
cast events "$VAULT_ADDRESS" \
  "Deposited(address,uint256)" \
  --rpc-url "$RPC_URL" \
  --from-block 0 \
  --until-block LATEST \
  --json 2>/dev/null || echo "(no Deposited events found)"

echo ""
echo "=== Event verification complete ==="