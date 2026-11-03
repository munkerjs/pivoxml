#!/usr/bin/env bash
# PivoAffiliate temasını (≥1.0.0, KENDİ BAŞINA çalışan affiliate inceleme teması; Pivomart gerekmez) PivoXML'in dağıttığı
# ZIP'e paketler (Mağaza Kurucu affiliate modu /provision ile kurar).
# Kullanım: bash scripts/build-pivoaffiliate.sh            (varlıkları derler, PHP sözdizimi + birim testleri, paketler)
#           SKIP_BUILD=1 bash scripts/build-pivoaffiliate.sh (derleme/test atlanır; dist/ hazır olmalı)
# Çıktı: apps/web/public/wp/pivoaffiliate-<sürüm>.zip (commit'lenir; tek ZIP kalır) +
#        apps/web/src/lib/affiliate/themeTexts.en.generated.json (tema metinleri İngilizce kaynağı — AI çevirisi için).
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
if grep -qE "^[[:space:]]*Template:" "$THEME_DIR/style.css"; then
  echo "✗ style.css'te 'Template:' var — PivoAffiliate ≥1.0.0 alt tema DEĞİL, kendi başına çalışır." >&2
  exit 1
fi

if [ -z "${SKIP_BUILD:-}" ]; then
  [ -d "$THEME_DIR/node_modules/esbuild" ] || (cd "$THEME_DIR" && npm ci --silent --no-audit --no-fund)
  (cd "$THEME_DIR" && node build.mjs >/dev/null)
  find "$THEME_DIR" -name "*.php" -not -path "*/node_modules/*" -print0 | xargs -0 -n1 php -l >/dev/null
  (cd "$THEME_DIR" && php tests/run.php | tail -1)
fi

# Mağaza Kurucu (affiliate) tr/en dışındaki dillerde tema metinlerini AI ile çevirir: kaynak = İngilizce paket (tek kaynak tema).
php -r 'define("ABSPATH", "/"); echo json_encode(include $argv[1], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT), "\n";' \
  "$THEME_DIR/lang/en.php" > "$REPO_ROOT/apps/web/src/lib/affiliate/themeTexts.en.generated.json"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
rsync -a --exclude ".DS_Store" --exclude "._*" --exclude "tests" --exclude "dev" --exclude "node_modules" \
  --exclude "build.mjs" --exclude "package.json" --exclude "package-lock.json" --exclude "CLAUDE.md" --exclude "assets/src" \
  "$THEME_DIR/" "$STAGE/pivoaffiliate/"
# Kurulum doğrulaması (eklenti /provision): kök klasör = slug, ana temada index.php + style.css zorunlu.
for f in style.css index.php functions.php assets/dist/pa.css assets/dist/pa.js; do
  [ -s "$STAGE/pivoaffiliate/$f" ] || { echo "✗ Pakette pivoaffiliate/$f yok." >&2; exit 1; }
done
OUT="$PUBLIC_WP/pivoaffiliate-$VERSION.zip"
mkdir -p "$PUBLIC_WP"
rm -f "$PUBLIC_WP"/pivoaffiliate-*.zip
(cd "$STAGE" && COPYFILE_DISABLE=1 zip -qr -X "$OUT" pivoaffiliate)
echo "✓ Paketlendi: apps/web/public/wp/pivoaffiliate-$VERSION.zip ($(du -h "$OUT" | cut -f1)) — commit'leyin."
