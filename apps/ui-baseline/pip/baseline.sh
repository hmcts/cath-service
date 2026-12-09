#!/usr/bin/env bash
# Records the pip baseline: gets pip ready (setup.sh), starts a fresh pip stack seeded from
# apps/ui-baseline/fixtures, then captures every list page, every other page and every journey
# into <out>. Journeys change data, so the stack is always recreated empty first; that is what
# makes two runs, on any machine, comparable.
#
# usage: baseline.sh [--env NAME] [--ticket N] [--list-type NAME]... [--route /path]... [--journey ID]... [pip checkouts dir] [output dir]
#   defaults: $UI_BASELINE_PIP_DIR or ~/.cache/ui-baseline/pip, and apps/ui-baseline/output/baseline
# --env records a deployed pip instead (environments.json, e.g. aat) at whatever it runs, into
# output/baseline-<env>. Nothing is built or started: the recording signs in as the environment's
# test accounts (pip/sign-in.ts), seeds data of its own beside everyone else's (pip/seed.ts, pip/run.ts)
# and deletes it again when it finishes, however it finishes (pip/cleanup.ts). Journeys change data
# they cannot all keep to the run's own, so they are not run against a deployed pip.
# Needs Docker, Node and corepack. The first run clones and builds pip (about 10 minutes); a
# baseline run then takes about 25 minutes.
# A ticket recording (--ticket, --list-type, --route or --journey) records only what the ticket
# names, picked as the check picks what to compare (pip/scope.ts), into output/baselines/<name>.
# It is a baseline of its own, with its own seed.json: pip gives its data new ids on every fresh
# stack, so its captures cannot be merged into another recording. `check --ticket N` uses it.
# pip-frontend is (re)started here, after the stack, because it does not survive its Redis being
# recreated. Set PARITY_CERT_DIR to serve it with the local CA's certificate (make-cert.sh).
set -euo pipefail

PARITY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_DIR="$(cd "$PARITY_DIR/../.." && pwd)"
# The repo's own tsx, by its path: npx could install a package on demand and run its scripts
TSX="$REPO_DIR/node_modules/.bin/tsx"
# A field of a JSON file (a mktemp file has no .json extension, so it is read rather than required)
json_field() { node --input-type=module -e 'import { readFileSync } from "node:fs"; console.log(JSON.parse(readFileSync(process.argv[1], "utf-8"))[process.argv[2]])' "$1" "$2"; }
SCOPE_ARGS=()
POSITIONAL=()
ENV_NAME=local
while [ $# -gt 0 ]; do
  case "$1" in
    --env)
      ENV_NAME="$2"
      shift 2
      ;;
    --env=*)
      ENV_NAME="${1#--env=}"
      shift
      ;;
    --ticket | --list-type | --route | --journey)
      SCOPE_ARGS+=("$1" "$2")
      shift 2
      ;;
    *)
      POSITIONAL+=("$1")
      shift
      ;;
  esac
done
set -- "${POSITIONAL[@]+"${POSITIONAL[@]}"}"
PIP_SRC="${1:-${UI_BASELINE_PIP_DIR:-$HOME/.cache/ui-baseline/pip}}"
DEFAULT_OUT="$PARITY_DIR/output/baseline"
[ "$ENV_NAME" != local ] && DEFAULT_OUT="$PARITY_DIR/output/baseline-$ENV_NAME"
SCOPE_FILE=""
if [ ${#SCOPE_ARGS[@]} -gt 0 ]; then
  SCOPE_FILE="$(mktemp)"
  (cd "$REPO_DIR" && "$TSX" apps/ui-baseline/pip/scope.ts --out "$SCOPE_FILE" "${SCOPE_ARGS[@]}")
  DEFAULT_OUT="$PARITY_DIR/output/baselines/$(json_field "$SCOPE_FILE" name)"
  [ "$ENV_NAME" != local ] && DEFAULT_OUT="$DEFAULT_OUT-$ENV_NAME"
fi
OUT="$(mkdir -p "${2:-$DEFAULT_OUT}" && cd "${2:-$DEFAULT_OUT}" && pwd)"
if [ -n "$SCOPE_FILE" ]; then
  # Nothing from an earlier recording into this folder may survive into this one
  rm -rf "$OUT/lists" "$OUT/pages" "$OUT/journeys" "$OUT/files" "$OUT/flat-files" "$OUT/downloads"
  mv "$SCOPE_FILE" "$OUT/scope.json"
  export UI_BASELINE_SCOPE="$OUT/scope.json"
fi
# How many targets a targets file has, so a step with nothing in scope is skipped
count_targets() { json_field "$1" length; }
# A step skipped in a ticket recording still leaves an empty index, which a check reads
empty_index() { mkdir -p "$1" && : > "$1/index.jsonl"; }
TOOL="$PARITY_DIR/core/cli.ts"
PIP_FRONTEND_URL="${PIP_FRONTEND_URL:-https://localhost:8180}"
FRONTEND_PID_FILE="${FRONTEND_PID_FILE:-/tmp/parity-pip-frontend.pid}"
FRONTEND_LOG="${FRONTEND_LOG:-$OUT/pip-frontend.log}"

step() { printf '\n== %s\n' "$*"; }
wait_for() {
  for _ in $(seq 1 100); do curl -sfk -o /dev/null "$1" && return 0; sleep 3; done
  echo "timed out waiting for $1" >&2
  exit 1
}

# The pip the steps below capture, and how they sign in there (pip/session.ts)
export UI_BASELINE_PIP_ENV="$ENV_NAME"
if [ "$ENV_NAME" != local ]; then
  # Where the deployed pip is, from environments.json
  PIP_FRONTEND_URL="$(node --input-type=module -e 'import { readFileSync } from "node:fs"; console.log(JSON.parse(readFileSync(process.argv[1], "utf-8"))[process.argv[2]].pip.baseUrl)' "$PARITY_DIR/environments.json" "$ENV_NAME")"
  cd "$REPO_DIR"
  # However the recording ends, what it seeded goes (and so does anything an earlier run left)
  trap 'step "Cleaning up what the recording seeded in pip $ENV_NAME"; "$TSX" apps/ui-baseline/pip/cleanup.ts --env "$ENV_NAME" || echo "Cleanup failed: run tsx apps/ui-baseline/pip/cleanup.ts --env $ENV_NAME again." >&2' EXIT
  step "Signing in to pip $ENV_NAME as its test accounts"
  "$TSX" apps/ui-baseline/pip/sign-in.ts --env "$ENV_NAME"
  step "Seeding pip $ENV_NAME"
  "$TSX" apps/ui-baseline/pip/seed.ts --env "$ENV_NAME"
  cp apps/ui-baseline/output/seed/pip.json "$OUT/seed.json"
  # What the environment runs: pip-frontend's /info has no commit, the APIs' do
  api_commit() { curl -sf "$1/info" | node --input-type=module -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).build.commit.slice(0,8))}catch{console.log("unknown")}})'; }
  env_url() { node --input-type=module -e 'import { readFileSync } from "node:fs"; console.log(JSON.parse(readFileSync(process.argv[1], "utf-8"))[process.argv[2]].pip[process.argv[3]])' "$PARITY_DIR/environments.json" "$ENV_NAME" "$1"; }
  PIP_COMMITS="pip-frontend@$ENV_NAME+pip-data-management@$(api_commit "$(env_url dataManagementUrl)")+pip-account-management@$(api_commit "$(env_url accountManagementUrl)")"
else
  "$PARITY_DIR/pip/setup.sh" "$PIP_SRC"
  PIP_SRC="$(cd "$PIP_SRC" && pwd)"

  step "Recreating the pip stack empty"
  # Credentials of the stack's own, made afresh: it is recreated empty, so none has to outlast
  # this run, and none is kept in the repository. docker-compose.yml and the steps below read them.
  PIP_PARITY_DB_PASSWORD="$(openssl rand -hex 32)"
  PIP_PARITY_CLIENT_SECRET="$(openssl rand -hex 32)"
  PIP_PARITY_AZURITE_KEY="$(openssl rand -base64 64 | tr -d '\n')"
  PIP_STORAGE_CONNECTION_STRING="DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=$PIP_PARITY_AZURITE_KEY;BlobEndpoint=http://localhost:20000/devstoreaccount1;"
  export PIP_PARITY_DB_PASSWORD PIP_PARITY_CLIENT_SECRET PIP_PARITY_AZURITE_KEY PIP_STORAGE_CONNECTION_STRING
  cd "$PARITY_DIR/pip"
  PIP_SRC="$PIP_SRC" docker compose down -v --remove-orphans
  PIP_SRC="$PIP_SRC" docker compose up -d
  wait_for http://localhost:18090/health
  wait_for http://localhost:16969/health
  node "$PARITY_DIR/pip/create-containers.mjs"

  step "Restarting pip-frontend"
  if [ -f "$FRONTEND_PID_FILE" ]; then kill "$(cat "$FRONTEND_PID_FILE")" 2>/dev/null || true; fi
  # Stop any pip-frontend started outside this script on the same port (lsof on macOS, ss on Linux)
  PORT="${PIP_FRONTEND_URL##*:}"
  if command -v lsof >/dev/null; then
    PIDS="$(lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null || true)"
  else
    PIDS="$(ss -ltnp 2>/dev/null | sed -n "s/.*:$PORT .*pid=\([0-9]*\).*/\1/p")"
  fi
  for pid in $PIDS; do kill "$pid" 2>/dev/null || true; done
  sleep 2
  nohup "$PARITY_DIR/pip/start-frontend.sh" "$PIP_SRC/pip-frontend" > "$FRONTEND_LOG" 2>&1 &
  echo $! > "$FRONTEND_PID_FILE"
  wait_for "$PIP_FRONTEND_URL/"

  cd "$REPO_DIR"
  step "Seeding pip"
  "$TSX" apps/ui-baseline/pip/seed.ts
  # The ids pip gave each publication, record and user; a check maps those in page URLs to CaTH's
  cp apps/ui-baseline/output/seed/pip.json "$OUT/seed.json"

  commit() { git -C "$PIP_SRC/$1" rev-parse --short=8 HEAD; }
  PIP_COMMITS="pip-frontend@$(commit pip-frontend)+pip-data-management@$(commit pip-data-management)+pip-account-management@$(commit pip-account-management)"
fi

step "Capturing list pages"
"$TSX" apps/ui-baseline/build-targets.ts pip "$PIP_COMMITS"
"$TSX" apps/ui-baseline/pip/scope-targets.ts lists apps/ui-baseline/output/targets/pip.json
if [ "$(count_targets apps/ui-baseline/output/targets/pip.json)" -gt 0 ]; then
  "$TSX" "$TOOL" capture --targets apps/ui-baseline/output/targets/pip.json --out "$OUT/lists" --concurrency 4 > "$OUT/lists.log" 2>&1 || true
  tail -1 "$OUT/lists.log"
else
  empty_index "$OUT/lists"
fi

# A step that records files (not captures) into <out>/<name>, its output kept in <name>.log. One that
# fails is named in FAILED_STEPS, which the run summary counts, so a recording whose files step
# crashed is not stored as a complete baseline (baseline push refuses it).
FAILED_STEPS=""
record_step() {
  local name="$1"
  shift
  if ! "$TSX" "$@" > "$OUT/$name.log" 2>&1; then
    FAILED_STEPS="${FAILED_STEPS:+$FAILED_STEPS,}$name"
  fi
  command grep -v "npm warn" "$OUT/$name.log" || true
}

step "Recording generated PDF and Excel files"
record_step files apps/ui-baseline/pip/record-files.ts "$OUT/files"

step "Recording flat files"
record_step flat-files apps/ui-baseline/pip/record-flat-files.ts "$OUT/flat-files"

step "Capturing other pages"
"$TSX" apps/ui-baseline/routes/build-page-targets.ts
"$TSX" apps/ui-baseline/pip/scope-targets.ts pages apps/ui-baseline/output/targets/pip-pages.json
if [ "$(count_targets apps/ui-baseline/output/targets/pip-pages.json)" -gt 0 ]; then
  "$TSX" "$TOOL" capture --targets apps/ui-baseline/output/targets/pip-pages.json --out "$OUT/pages" --concurrency 4 > "$OUT/pages.log" 2>&1 || true
  tail -1 "$OUT/pages.log"
else
  empty_index "$OUT/pages"
fi

step "Recording downloads"
record_step downloads apps/ui-baseline/pip/record-downloads.ts "$OUT/downloads"

step "Running journeys"
JOURNEYS=""
[ -n "${UI_BASELINE_SCOPE:-}" ] && JOURNEYS="$(node --input-type=module -e 'import { readFileSync } from "node:fs"; console.log(JSON.parse(readFileSync(process.argv[1], "utf-8")).journeys.join(","))' "$UI_BASELINE_SCOPE")"
if [ "$ENV_NAME" != local ]; then
  echo "not run against a deployed pip"
  empty_index "$OUT/journeys"
elif [ -z "${UI_BASELINE_SCOPE:-}" ]; then
  "$TSX" "$TOOL" journeys --module apps/ui-baseline/pip/journeys/index.ts --out "$OUT/journeys" > "$OUT/journeys.log" 2>&1 || true
  tail -1 "$OUT/journeys.log"
elif [ -n "$JOURNEYS" ]; then
  "$TSX" "$TOOL" journeys --module apps/ui-baseline/pip/journeys/index.ts --out "$OUT/journeys" --only "$JOURNEYS" > "$OUT/journeys.log" 2>&1 || true
  tail -1 "$OUT/journeys.log"
else
  echo "none in scope"
fi

step "Writing run summary"
node --input-type=module -e '
import fs from "node:fs";
import path from "node:path";
const out = process.argv[1];
const lines = (file) => fs.existsSync(file) ? fs.readFileSync(file, "utf-8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
// Every capture a step was asked for, as captureBatch expands the targets file: a page in each of its
// languages, at desktop or mobile width (a mobile target has the same id as the page, and the state "mobile")
const width = (mobile) => (mobile ? "mobile" : "desktop");
const asked = (file) => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf-8")).flatMap((t) => (t.locales ?? [t.locale ?? "en"]).map((locale) => [t.id, locale, width(t.viewport === "mobile")].join("|"))) : [];
// Pairs asked for that never reached the index: all of them when the capture step died before writing
// one (Chromium would not start, say), which its log then has no count of failures for
const missing = (targetsFile, index) => {
  const captured = new Set(index.map((c) => [c.id, c.locale, width(c.state === "mobile")].join("|")));
  return asked(targetsFile).filter((pair) => !captured.has(pair));
};
const lists = lines(path.join(out, "lists/index.jsonl")), pages = lines(path.join(out, "pages/index.jsonl")), journeys = lines(path.join(out, "journeys/index.jsonl")), files = lines(path.join(out, "files/index.jsonl")), downloads = lines(path.join(out, "downloads/index.jsonl"));
const missingCaptures = [...missing(process.argv[4], lists), ...missing(process.argv[5], pages)];
// File steps that failed, or that left no index of what they recorded (record_step)
const failedSteps = [...new Set([
  ...(process.argv[6] ? process.argv[6].split(",") : []),
  ...["files", "downloads"].filter((step) => !fs.existsSync(path.join(out, step, "index.jsonl")))
])];
const summary = {
  finishedAt: new Date().toISOString(),
  pip: process.argv[2],
  // Where it was recorded: local (a fresh, pinned stack) or a deployed environment
  environment: process.argv[3],
  // A ticket recording: what it was limited to (pip/scope.ts); absent for a full recording
  scope: fs.existsSync(path.join(out, "scope.json")) ? JSON.parse(fs.readFileSync(path.join(out, "scope.json"), "utf-8")) : undefined,
  // A capture fails when pip answers other than the target expects (the not-found page expects 404).
  // Captures that failed outright (e.g. pip down) never reach the index; the capture logs count them
  failedCaptures: [...lists, ...pages].filter((c) => c.status !== (c.source?.expectedStatus ?? 200)).length +["lists.log", "pages.log"].reduce((sum, log) => {
    const match = fs.existsSync(path.join(out, log)) && fs.readFileSync(path.join(out, log), "utf-8").match(/(\d+) failed/g);
    return sum + (match ? Number(match.at(-1).split(" ")[0]) : 0);
  }, 0),
  // Pages asked for and not captured at all, counted on their own so a step that crashed cannot pass
  missingCaptures: missingCaptures.length,
  captures: { listPages: lists.length, otherPages: pages.length, journeyRuns: journeys.length, journeyCheckpoints: journeys.reduce((sum, j) => sum + j.steps, 0), generatedFiles: files.length, downloads: downloads.length },
  failedJourneys: journeys.filter((j) => !j.ok).map((j) => `${j.journey} ${j.locale}: ${j.error?.split("\n")[0]}`),
  failedSteps
};
fs.writeFileSync(path.join(out, "run.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
if (missingCaptures.length) console.error("not captured: " + missingCaptures.slice(0, 20).join(", ") + (missingCaptures.length > 20 ? ", ..." : ""));
if (failedSteps.length) console.error("steps that failed: " + failedSteps.join(", "));
if (summary.failedCaptures || summary.missingCaptures || summary.failedJourneys.length || failedSteps.length) process.exit(1);
' "$OUT" "$PIP_COMMITS" "$ENV_NAME" apps/ui-baseline/output/targets/pip.json apps/ui-baseline/output/targets/pip-pages.json "$FAILED_STEPS" || {
  echo >&2
  echo "The baseline is incomplete: some captures, journeys or file steps failed (see above and the *.log files in $OUT)." >&2
  if [ "$ENV_NAME" = local ] && ! curl -sfk -o /dev/null "$PIP_FRONTEND_URL/"; then
    echo "pip-frontend is no longer running. It is usually killed for lack of memory: stop other things (e.g. CaTH) and re-run." >&2
  fi
  exit 1
}
