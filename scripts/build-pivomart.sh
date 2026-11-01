#!/usr/bin/env bash
# Pivomart temasını PivoXML'in dağıttığı ZIP'e paketler (Site > Tasarım > Pivomart "Kur / Güncelle" bu ZIP'i kurar).
# Kullanım: bash scripts/build-pivomart.sh            (varlıkları derleyip paketler)
#           SKIP_BUILD=1 bash scripts/build-pivomart.sh (derlemeden paketler)
# Tema bu depoda: wordpress/pivomart (2026-11-01'de ~/Projects/pivomart'tan geçmişiyle taşındı; PIVOMART_DIR ile değiştirilebilir).
# Çıktı: apps/web/public/wp/pivomart-<sürüm>.zip
# (commit'lenir; tek ZIP kalır). Sürüm theme/pivomart/style.css'ten okunur ve apps/web/src/lib/storefront/theme.ts
# (PIVOMART_THEME_VERSION) ile AYNI olmalı — uyuşmazsa hedef site yanlış sürümü "zaten kurulu" sanar.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PIVOMART_DIR="${PIVOMART_DIR:-$REPO_ROOT/wordpress/pivomart}"
THEME_DIR="$PIVOMART_DIR/theme/pivomart"
PUBLIC_WP="$REPO_ROOT/apps/web/public/wp"

[ -f "$THEME_DIR/style.css" ] || { echo "✗ $THEME_DIR/style.css bulunamadı (PIVOMART_DIR?)" >&2; exit 1; }
VERSION="$(grep -oE "Version:[[:space:]]*[0-9.]+" "$THEME_DIR/style.css" | grep -oE "[0-9.]+" | head -1)"
TS_VERSION="$(sed -nE 's/.*PIVOMART_THEME_VERSION[[:space:]]*=[[:space:]]*"([^"]+)".*/\1/p' "$REPO_ROOT/apps/web/src/lib/storefront/theme.ts" | head -1)"
if [ "$VERSION" != "$TS_VERSION" ]; then
  echo "✗ Sürüm uyuşmuyor: style.css=$VERSION, theme.ts(PIVOMART_THEME_VERSION)=$TS_VERSION — eşitleyin." >&2
  exit 1
fi

# Sürüm iki yerde (tema kuralı): style.css Version + functions.php PM_VERSION (varlık/önbellek anahtarı).
PM_VERSION="$(sed -nE "s/.*define\([[:space:]]*'PM_VERSION'[[:space:]]*,[[:space:]]*'([^']+)'.*/\1/p" "$THEME_DIR/functions.php" | head -1)"
if [ "$VERSION" != "$PM_VERSION" ]; then
  echo "✗ Sürüm uyuşmuyor: style.css=$VERSION, functions.php(PM_VERSION)=$PM_VERSION — eşitleyin." >&2
  exit 1
fi

if [ -z "${SKIP_BUILD:-}" ]; then
  [ -d "$PIVOMART_DIR/node_modules" ] || (cd "$PIVOMART_DIR" && npm ci --silent)
  (cd "$PIVOMART_DIR" && npm run build --silent && php tests/unit/run.php | tail -1)
fi

# Panelin Mağaza Kurucu kataloğu (şablon + bileşen + ikon) temadan üretilir — tek kaynak tema; siteye dokunmadan plan kurulur.
php "$PIVOMART_DIR/dev/bin/catalog.php" > "$REPO_ROOT/apps/web/src/lib/storefront/pivomart/catalog.generated.json"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
rsync -a --exclude ".DS_Store" --exclude "._*" --exclude "node_modules" --exclude "tests" "$THEME_DIR/" "$STAGE/pivomart/"
OUT="$PUBLIC_WP/pivomart-$VERSION.zip"
mkdir -p "$PUBLIC_WP"
rm -f "$PUBLIC_WP"/pivomart-*.zip
(cd "$STAGE" && zip -qr -X "$OUT" pivomart)
echo "✓ Paketlendi: apps/web/public/wp/pivomart-$VERSION.zip ($(du -h "$OUT" | cut -f1)) — commit'leyin."
