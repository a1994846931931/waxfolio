#!/usr/bin/env bash
# Build a release tarball for versioned directory deploys (see docs/Deploy.md).
# Usage: ./package.sh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

PROJECT_NAME="waxfolio"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"

VERSION="$(node -p "require('./package.json').version" 2>/dev/null || echo unknown)"
VERSION="$(echo "$VERSION" | tr -cd '0-9A-Za-z._-')"
if [[ -z "$VERSION" ]]; then
  VERSION="unknown"
fi

COMMIT_ID="nogit"
if command -v git >/dev/null 2>&1; then
  COMMIT_ID="$(git rev-parse --short HEAD 2>/dev/null || echo nogit)"
fi
COMMIT_ID="$(echo "$COMMIT_ID" | tr -cd '0-9A-Za-z')"
if [[ -z "$COMMIT_ID" ]]; then
  COMMIT_ID="nogit"
fi

PACKAGE_NAME="${PROJECT_NAME}_v${VERSION}_g${COMMIT_ID}_${TIMESTAMP}.tar.gz"
STAGING_DIR="$ROOT_DIR/.pack-staging"

# Keep only the newest tarball in the repo root.
rm -f "${PROJECT_NAME}"_v*.tar.gz

echo "=========================================="
echo "Packaging ${PROJECT_NAME}"
echo "  version: ${VERSION}"
echo "  git:     ${COMMIT_ID}"
echo "  output:  ${PACKAGE_NAME}"
echo "=========================================="

echo "==> build"
npm run build

echo "==> stage"
rm -rf "$STAGING_DIR"
mkdir -p "$STAGING_DIR"

# Runtime
cp -R dist "$STAGING_DIR/"
cp -R public "$STAGING_DIR/"
cp package.json package-lock.json "$STAGING_DIR/"

# Optional process helpers
cp ecosystem.config.cjs deploy.sh package.sh "$STAGING_DIR/"
chmod +x "$STAGING_DIR/deploy.sh" "$STAGING_DIR/package.sh"

# Docs & license (keep in the tarball for air-gapped / community installs)
cp LICENSE README.md THIRD_PARTY_NOTICES.md .env.example "$STAGING_DIR/"
mkdir -p "$STAGING_DIR/docs"
cp docs/Deploy.md docs/Auth.md docs/Design.md docs/UI.md "$STAGING_DIR/docs/" 2>/dev/null || true

BUILD_TIME="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
cat > "$STAGING_DIR/BUILD_INFO.json" <<EOF
{
  "name": "${PROJECT_NAME}",
  "version": "${VERSION}",
  "gitSha": "${COMMIT_ID}",
  "builtAt": "${BUILD_TIME}",
  "node": "$(node -v)"
}
EOF

echo "==> archive"
rm -f "$PACKAGE_NAME"
tar -czf "$PACKAGE_NAME" -C "$STAGING_DIR" .

echo "==> verify"
LISTING="$(tar -tzf "$PACKAGE_NAME" | sed 's|^\./||')"
MISSING=0
for required in dist/index.js public/assets/app.js package.json ecosystem.config.cjs deploy.sh LICENSE .env.example; do
  if ! grep -Fxq "$required" <<<"$LISTING"; then
    echo "error: tarball missing ${required}"
    MISSING=1
  fi
done
if [[ "$MISSING" -ne 0 ]]; then
  rm -f "$PACKAGE_NAME"
  rm -rf "$STAGING_DIR"
  exit 1
fi

rm -rf "$STAGING_DIR"

echo ""
echo "Done: ${PACKAGE_NAME}"
echo "Size: $(du -h "$PACKAGE_NAME" | awk '{print $1}')"
echo ""
echo "Excluded: node_modules, .env, data/, logs/, src/, inner-docs/"
echo "Next: upload → mkdir vN && tar xzf … -C vN → configure shared ../.env → ./deploy.sh"
echo "See docs/Deploy.md"
