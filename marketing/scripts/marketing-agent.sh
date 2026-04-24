#!/bin/bash
# UnScroll marketing agent — runs scanner, scheduler, and metrics.
# Invoked twice daily by cron. Each script runs independently; one
# failure does not block the others.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_FILE="/home/joshi/.claude/marketing-agent.log"
PYTHON="python3"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG_FILE"
}

run_script() {
  local name="$1"
  local script="$2"
  local rc
  log "START $name"
  if $PYTHON "$SCRIPT_DIR/$script" >> "$LOG_FILE" 2>&1; then
    log "OK    $name"
  else
    rc=$?
    log "FAIL  $name (exit $rc)"
    return "$rc"
  fi
}

log "=== marketing-agent run ==="

run_script "reddit-scanner"      "reddit-scanner.py"      || true
run_script "campaign-scheduler"  "campaign-scheduler.py"  || true
run_script "metrics-tracker"     "metrics-tracker.py"     || true

log "=== done ==="
