#!/usr/bin/env bash
# Applies the built bundle to the running test instance. No restart needed: the
# Lovelace resource carries ?v= with a hash of the bundle, so this script points
# the resource at the new file and a plain reload of the dashboard picks it up.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(dirname "$here")"
config="$here/config"
name=ha-alarmo-test
port=8123

cp "$repo/dist/ha_alarmo-card-feature.js" "$config/www/ha_alarmo-card-feature/ha_alarmo-card-feature.js"
echo "copied the bundle into config/www/"

if ! docker ps --format '{{.Names}}' | grep -qx "$name"; then
  echo "$name is not running: run ./test-ha/start.sh"
  exit 0
fi

# The host a sandboxed daemon runs on, since localhost is not it.
host=localhost
if [[ "${DOCKER_HOST:-}" == tcp://*:* ]]; then
  host="${DOCKER_HOST#tcp://}"
  host="${host%%:*}"
fi

node "$here/setup.mjs" --url "http://$host:$port" --resource-only
