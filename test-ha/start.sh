#!/usr/bin/env bash
# Starts the Home Assistant test instance for the card and applies everything it
# needs: the Alarmo integration, the built bundle, the Lovelace resource and the
# test dashboard. Safe to run again, it only does what is missing.
#
#   ./test-ha/start.sh [--port 8123] [--name ha-alarmo-test] [--image IMAGE] [--no-setup]
#
# The docker daemon is the one DOCKER_HOST points at, so on the sandbox machine
# the instance is reachable under that host's address, not under localhost.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(dirname "$here")"
config="$here/config"

port=8123
name=ha-alarmo-test
image=ghcr.io/home-assistant/home-assistant:stable
alarmo_version=1.10.19
run_setup=1

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) port="$2"; shift 2 ;;
    --name) name="$2"; shift 2 ;;
    --image) image="$2"; shift 2 ;;
    --no-setup) run_setup=0; shift ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

mkdir -p "$config/www/ha_alarmo-card-feature"

# The card bundle: what a release publishes, straight out of dist/.
if [[ ! -f "$repo/dist/ha_alarmo-card-feature.js" ]]; then
  echo "==> building the bundle"
  (cd "$repo" && npm run build)
fi
cp "$repo/dist/ha_alarmo-card-feature.js" "$config/www/ha_alarmo-card-feature/ha_alarmo-card-feature.js"

# Alarmo is not part of the repository, so pull its release zip when it is gone.
if [[ ! -f "$config/custom_components/alarmo/manifest.json" ]]; then
  echo "==> fetching Alarmo $alarmo_version"
  zip="$here/alarmo.zip"
  curl -fsSL -o "$zip" \
    "https://github.com/nielsfaber/alarmo/releases/download/v$alarmo_version/alarmo.zip"
  mkdir -p "$config/custom_components/alarmo"
  python3 - "$zip" "$config/custom_components/alarmo" <<'PY'
import shutil, sys, zipfile, os

zip_path, target = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(zip_path) as archive:
    archive.extractall(target)
os.remove(zip_path)
PY
fi

if docker ps --format '{{.Names}}' | grep -qx "$name"; then
  echo "==> $name is already running"
elif docker ps -a --format '{{.Names}}' | grep -qx "$name"; then
  echo "==> starting the existing $name"
  docker start "$name" >/dev/null
else
  echo "==> creating $name on port $port"
  docker run -d --name "$name" --restart unless-stopped \
    -p "$port:8123" -e TZ=Europe/Zurich \
    -v "$config:/config" \
    "$image" >/dev/null
fi

# The host a sandboxed daemon runs on, since localhost is not it.
host=localhost
if [[ "${DOCKER_HOST:-}" == tcp://*:* ]]; then
  host="${DOCKER_HOST#tcp://}"
  host="${host%%:*}"
fi
url="http://$host:$port"

if [[ $run_setup == 1 ]]; then
  echo "==> waiting for Home Assistant at $url"
  # Any answer counts: /api/ replies 401 while the instance is up but unauthenticated,
  # and 503 while it is still starting.
  for _ in $(seq 1 60); do
    code="$(curl -s -m 3 -o /dev/null -w '%{http_code}' "$url/api/" || true)"
    [[ "$code" != "000" && "$code" != "503" ]] && break
    sleep 3
  done
  [[ "$code" == "000" ]] && { echo "Home Assistant did not answer at $url" >&2; exit 1; }
  node "$here/setup.mjs" --url "$url"
fi

cat <<EOF

  dashboard  $url/alarmo-test
  login      test / alarmotest123
  alarm code 1234
EOF
