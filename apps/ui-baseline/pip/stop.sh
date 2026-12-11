#!/usr/bin/env bash
# Stops the local pip started by baseline.sh: pip-frontend, then the backend stack (data kept
# until the next baseline run recreates it).
set -euo pipefail

FRONTEND_PID_FILE="${FRONTEND_PID_FILE:-/tmp/parity-pip-frontend.pid}"

if [ -f "$FRONTEND_PID_FILE" ]; then
  kill "$(cat "$FRONTEND_PID_FILE")" 2>/dev/null || true
  rm -f "$FRONTEND_PID_FILE"
fi
# By the project's label rather than through docker-compose.yml, which cannot be read without the
# jar paths and the credentials baseline.sh made for the stack
CONTAINERS="$(docker ps -q --filter label=com.docker.compose.project=pip-parity)"
# shellcheck disable=SC2086 # one container id per word
[ -n "$CONTAINERS" ] && docker stop $CONTAINERS
exit 0
