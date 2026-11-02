#!/usr/bin/env bash
# PivoAffiliate alt temasını PivoXML'in dağıttığı ZIP'e paketler (Mağaza Kurucu affiliate modu / Site > Tasarım bu ZIP'i kurar).
# Kullanım: bash scripts/build-pivoaffiliate.sh            (varlıkları derleyip test edip paketler)
#           SKIP_BUILD=1 bash scripts/build-pivoaffiliate.sh
# Çıktı: apps/web/public/wp/pivoaffiliate-<sürüm>.zip (commit'lenir; tek ZIP kalır). Ebeveyn Pivomart ayrıca kurulu olmalı.
# Sürüm 3 yerde: style.css Version + functions.php PA_VERSION + theme.ts PIVOAFFILIATE_THEME_VERSION (betik denetler).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
THEME_DIR="$REPO_ROOT/wordpress/pivoaffiliate"
PUBLIC_WP="$REPO_ROOT/apps/web/public/wp"

VERSION="$(grep -oE "Version:[[:space:]]*[0-9.]+" "$THEME_DIR/style.css" | grep -oE "[0-9.]+" | head -1)"
PA_VERSION="$(sed -nE "s/.*define\([[:space:]]*'PA_VERSION'[[:space:]]*,[[:space:]]*'([^']+)'.*/\1/p" "$THEME_DIR/functions.php" | head -1)"
TS_VERSION="$(sed -nE 's/.*PIVOAFFILIATE_THEME_VERSION[[:space:]]*=[[:space:]]*"([^"]+)".*/\1/p' "$REPO_ROOT/apps/web/src/lib/storefront/theme.ts" | head -1)"
if [ "$VERSION" != "$PA_VERSION" ] || [ "$VERSION" != "$TS_VERSION" ]; then
  echo "✗ Sürüm uyuşmuyor: style.css=$VERSION, functions.php(PA_VERSION)=$PA_VERSION, theme.ts=$TS_VERSION — eşitleyin." >&2
  exit 1
fi

if [ -z "${SKIP_BUILD:-}" ]; then
  [ -d "$REPO_ROOT/wordpress/pivomart/node_modules" ] || (cd "$REPO_ROOT/wordpress/pivomart" && npm ci --silent)
  (cd "$THEME_DIR" && node build.mjs >/dev/null && php tests/run.php | tail -1)
fi

# Mağaza Kurucu (affiliate) tr/en dışındaki dillerde tema metinlerini AI ile çevirir: kaynak = İngilizce paket (tek kaynak tema).
php -r 'define("ABSPATH", "/"); echo json_encode(include $argv[1], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT), "\n";' \
  "$THEME_DIR/lang/en.php" > "$REPO_ROOT/apps/web/src/lib/affiliate/themeTexts.en.generated.json"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
rsync -a --exclude ".DS_Store" --exclude "._*" --exclude "tests" --exclude "dev" --exclude "build.mjs" --exclude "CLAUDE.md" "$THEME_DIR/" "$STAGE/pivoaffiliate/"
OUT="$PUBLIC_WP/pivoaffiliate-$VERSION.zip"
mkdir -p "$PUBLIC_WP"
rm -f "$PUBLIC_WP"/pivoaffiliate-*.zip
(cd "$STAGE" && zip -qr -X "$OUT" pivoaffiliate)
echo "✓ Paketlendi: apps/web/public/wp/pivoaffiliate-$VERSION.zip ($(du -h "$OUT" | cut -f1)) — commit'leyin."
