#!/usr/bin/env bash
# Applies the built bundle to the running test instance (no restart needed,
# a browser hard-reload picks it up because of the ?v= cache buster).
set -euo pipefail

cd "$(dirname "$0")"
REPO="$(cd .. && pwd)"

cp "$REPO/dist/ha_alarmo-card-feature.js" config/www/ha_alarmo-card-feature/ha_alarmo-card-feature.js
echo "copied $(grep -o '"version": *"[^"]*"' "$REPO/package.json" | head -1) into config/www/"
