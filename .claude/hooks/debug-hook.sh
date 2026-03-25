#!/usr/bin/env bash
# Temporary debug hook — logs everything to a file
DEBUG_LOG="/z/DEV/cryptoduels/.claude/hooks/debug-output.txt"

echo "=== $(date) ===" >> "$DEBUG_LOG"
echo "ARGS: $*" >> "$DEBUG_LOG"
echo "ENV CLAUDE vars:" >> "$DEBUG_LOG"
env | grep -i claude >> "$DEBUG_LOG" 2>/dev/null
echo "ENV TOOL vars:" >> "$DEBUG_LOG"
env | grep -i tool >> "$DEBUG_LOG" 2>/dev/null
echo "STDIN:" >> "$DEBUG_LOG"
timeout 2 cat >> "$DEBUG_LOG" 2>/dev/null
echo "" >> "$DEBUG_LOG"
echo "=== END ===" >> "$DEBUG_LOG"

echo '{"decision":"allow"}'
