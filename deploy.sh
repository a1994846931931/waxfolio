#!/usr/bin/env bash
# Optional PM2 helper for a versioned release directory.
# Run from the unpacked release (e.g. /opt/waxfolio/v3), not from the shared root.
# Usage: ./deploy.sh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

APP_NAME="waxfolio"

echo "=========================================="
echo "Deploy ${APP_NAME}"
echo "  cwd: ${ROOT_DIR}"
echo "=========================================="

if ! command -v node >/dev/null 2>&1; then
  echo "error: Node.js not found"
  exit 1
fi

if [[ ! -f dist/index.js ]]; then
  echo "error: dist/index.js missing — unpack a release built with ./package.sh"
  exit 1
fi

if ! command -v pm2 >/dev/null 2>&1; then
  echo "PM2 not found; installing globally..."
  npm install -g pm2
fi

mkdir -p logs

echo "==> install production dependencies"
npm install --omit=dev

if [[ ! -f .env && ! -f ../.env ]]; then
  echo "warning: no .env in this directory or parent — copy .env.example to the shared root"
fi

if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  echo "==> replacing existing PM2 process ${APP_NAME}"
  pm2 delete "$APP_NAME" || true
fi

echo "==> start from current directory"
pm2 start ecosystem.config.cjs --update-env
pm2 save

echo ""
echo "Deployed."
echo "  status: pm2 status"
echo "  logs:   pm2 logs ${APP_NAME}"
echo "  check:  pm2 show ${APP_NAME} | grep -E 'exec cwd|script path|status'"
echo ""
echo "Remember: BASE_URL is origin only; path prefix goes in PUBLIC_PATH_PREFIX."
echo "See docs/Deploy.md"
