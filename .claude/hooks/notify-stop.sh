#!/usr/bin/env bash
# Desktop notification when Claude stops responding.
# Event: Stop | Async: true (non-blocking)
powershell.exe -Command "[Console]::Beep(800, 200); [Console]::Beep(1000, 200)" 2>/dev/null
exit 0
