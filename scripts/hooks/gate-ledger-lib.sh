# shellcheck shell=sh
# Gate ledger — records what each hook gate did, in microseconds.
#
# Sourced by pre-commit.sh and pre-push.sh. Recording must never block a commit,
# so every write is best-effort and every failure is swallowed.
#
# Why shell and not node: spawning node costs ~60 ms, which is more than most
# gates take. A `printf >>` costs microseconds.
#
# Format: ISO_TIMESTAMP <TAB> GATE <TAB> OUTCOME [<TAB> DETAIL]
#   outcome: pass | find | skip

GATE_LEDGER="${GIT_DIR:-.git}/gate-ledger.tsv"

# Timestamp without spawning date(1) where the shell can do it.
_gate_timestamp() {
  # GNU date supports this; elsewhere fall back to seconds since epoch.
  date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || echo "0"
}

# Record one gate outcome. Usage: gate_record <gate> <outcome> [detail]
gate_record() {
  _gr_gate="$1"
  _gr_outcome="$2"
  _gr_detail="${3:-}"
  # A detail containing a tab or newline would corrupt the record; drop it.
  _gr_detail=$(printf '%s' "$_gr_detail" | tr '\t\n' '  ')
  printf '%s\t%s\t%s\t%s\n' "$(_gate_timestamp)" "$_gr_gate" "$_gr_outcome" "$_gr_detail" \
    >>"$GATE_LEDGER" 2>/dev/null || true
}

# Run a gate, record pass/find, and return its exit code unchanged.
# Usage: gate_run <gate> <command...>
gate_run() {
  _gu_gate="$1"
  shift
  "$@"
  _gu_code=$?
  if [ "$_gu_code" -eq 0 ]; then
    gate_record "$_gu_gate" pass
  else
    gate_record "$_gu_gate" find
  fi
  return "$_gu_code"
}

# Record a gate that could not run. Usage: gate_skip <gate> <reason>
gate_skip() {
  gate_record "$1" skip "$2"
}

# --- Parallel batch ---------------------------------------------------------
# Gates that only read the staged tree have no ordering dependency on each
# other, so running them one after another spends the sum of their times to
# learn nothing extra. Measured on this repo: the eight node gates cost ~660 ms
# together, biome ~2 s, the doc gate ~1.2 s, and the hook was ~3.5 s wall clock.
#
# Ordering is preserved for the reader: output is replayed in the order gates
# were added, so a failure still appears where it used to. Only execution
# overlaps.
#
# Usage:
#   gate_batch_start
#   gate_batch_add <gate> <command...>
#   gate_batch_join   # replays output in order; returns 1 if any gate failed

gate_batch_start() {
  GATE_BATCH_DIR=$(mktemp -d)
  GATE_BATCH_ORDER=""
}

gate_batch_add() {
  _gb_gate="$1"
  shift
  GATE_BATCH_ORDER="$GATE_BATCH_ORDER $_gb_gate"
  # Subshell: the gate's exit code is captured, not lost to `wait`.
  #
  # `set +e` is load-bearing. A plain subshell INHERITS `set -e` from the hook,
  # so a failing gate killed the subshell before `echo $?` ran: the rc file was
  # never written and gate_batch_join's `|| echo 1` substituted a synthetic 1.
  # It still read as failure, but a gate that exits 127 (binary missing) became
  # indistinguishable from one that exits 1 (the gate ran and failed). Measured
  # 2026-11-06: without `set +e` the rc file is empty; with it, 127.
  ( set +e; "$@" >"$GATE_BATCH_DIR/$_gb_gate.out" 2>&1; echo $? >"$GATE_BATCH_DIR/$_gb_gate.rc" ) &
}

# Same, for a member that is itself a group whose gates already recorded
# themselves through gate_run. Recording here too would double-count.
gate_batch_add_silent() {
  _gb_gate="$1"
  shift
  GATE_BATCH_ORDER="$GATE_BATCH_ORDER $_gb_gate"
  printf '1' >"$GATE_BATCH_DIR/$_gb_gate.silent"
  # Same `set +e` as gate_batch_add, for the same reason: capture the exit
  # code instead of dying before the write.
  ( set +e; "$@" >"$GATE_BATCH_DIR/$_gb_gate.out" 2>&1; echo $? >"$GATE_BATCH_DIR/$_gb_gate.rc" ) &
}

gate_batch_join() {
  wait
  _gj_failed=0
  for _gj_gate in $GATE_BATCH_ORDER; do
    cat "$GATE_BATCH_DIR/$_gj_gate.out" 2>/dev/null
    _gj_rc=$(cat "$GATE_BATCH_DIR/$_gj_gate.rc" 2>/dev/null || echo 1)
    if [ -e "$GATE_BATCH_DIR/$_gj_gate.silent" ]; then
      [ "$_gj_rc" -eq 0 ] || _gj_failed=1
      continue
    fi
    if [ "$_gj_rc" -eq 0 ]; then
      gate_record "$_gj_gate" pass
    else
      gate_record "$_gj_gate" find
      _gj_failed=1
    fi
  done
  cleanup_batch_dir
  return "$_gj_failed"
}

# Separate function so the destructive call is one auditable line.
cleanup_batch_dir() {
  if [ -n "$GATE_BATCH_DIR" ] && [ -d "$GATE_BATCH_DIR" ]; then
    find "$GATE_BATCH_DIR" -type f -delete 2>/dev/null
    rmdir "$GATE_BATCH_DIR" 2>/dev/null
  fi
}
