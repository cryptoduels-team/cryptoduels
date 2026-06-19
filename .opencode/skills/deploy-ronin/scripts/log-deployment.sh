#!/usr/bin/env bash
# Appends deployment info to a persistent log file.
# Usage: ./log-deployment.sh <network> <contract> <address> <txHash>
# Example: ./log-deployment.sh saigon GameResolver 0x1234...abcd 0xabcd...1234
#
# The log file lives alongside this script for persistence across sessions.

set -euo pipefail

if [ $# -lt 4 ]; then
  echo "Usage: $0 <network> <contract> <address> <txHash>"
  echo "Example: $0 saigon GameResolver 0x1234...abcd 0xabcd...1234"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_FILE="${SCRIPT_DIR}/deployments.log"

NETWORK="$1"
CONTRACT="$2"
ADDRESS="$3"
TX_HASH="$4"
TIMESTAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

echo "${TIMESTAMP} | ${NETWORK} | ${CONTRACT} | ${ADDRESS} | ${TX_HASH}" >> "${LOG_FILE}"
echo "Logged: ${CONTRACT} on ${NETWORK} at ${ADDRESS}"
