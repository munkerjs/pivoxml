#!/usr/bin/env bash
# Pivomart temasını PivoXML'in dağıttığı ZIP'e paketler (Site > Tasarım > Pivomart "Kur / Güncelle" bu ZIP'i kurar).
# Kullanım: bash scripts/build-pivomart.sh            (varlıkları derleyip paketler)
#           SKIP_BUILD=1 bash scripts/build-pivomart.sh (derlemeden paketler)
# Tema ayrı repoda: PIVOMART_DIR (varsayılan ~/Projects/pivomart). Çıktı: apps/web/public/wp/pivomart-<sürüm>.zip
# (commit'lenir; tek ZIP kalır). Sürüm theme/pivomart/style.css'ten okunur ve apps/web/src/lib/storefront/theme.ts
# (PIVOMART_THEME_VERSION) ile AYNI olmalı — uyuşmazsa hedef site yanlış sürümü "zaten kurulu" sanar.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PIVOMART_DIR="${PIVOMART_DIR:-$HOME/Projects/pivomart}"
THEME_DIR="$PIVOMART_DIR/theme/pivomart"
PUBLIC_WP="$REPO_ROOT/apps/web/public/wp"

[ -f "$THEME_DIR/style.css" ] || { echo "✗ $THEME_DIR/style.css bulunamadı (PIVOMART_DIR?)" >&2; exit 1; }
VERSION="$(grep -oE "Version:[[:space:]]*[0-9.]+" "$THEME_DIR/style.css" | grep -oE "[0-9.]+" | head -1)"
TS_VERSION="$(sed -nE 's/.*PIVOMART_THEME_VERSION[[:space:]]*=[[:space:]]*"([^"]+)".*/\1/p' "$REPO_ROOT/apps/web/src/lib/storefront/theme.ts" | head -1)"
if [ "$VERSION" != "$TS_VERSION" ]; then
  echo "✗ Sürüm uyuşmuyor: style.css=$VERSION, theme.ts(PIVOMART_THEME_VERSION)=$TS_VERSION — eşitleyin." >&2
  exit 1
fi

if [ -z "${SKIP_BUILD:-}" ]; then
  (cd "$PIVOMART_DIR" && npm run build --silent)
fi

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
rsync -a --exclude ".DS_Store" --exclude "node_modules" --exclude "tests" "$THEME_DIR/" "$STAGE/pivomart/"
OUT="$PUBLIC_WP/pivomart-$VERSION.zip"
mkdir -p "$PUBLIC_WP"
rm -f "$PUBLIC_WP"/pivomart-*.zip
(cd "$STAGE" && zip -qr -X "$OUT" pivomart)
echo "✓ Paketlendi: apps/web/public/wp/pivomart-$VERSION.zip ($(du -h "$OUT" | cut -f1)) — commit'leyin."
