#!/usr/bin/env bash
# Velocity Storefront temasını kuruluma hazır bir .zip'e paketler.
# Kullanım: bash wordpress/velocity-theme/build.sh
# Çıktı: wordpress/dist/velocity-theme-<sürüm>.zip  (WP admin > Görünüm > Temalar > Yeni Ekle > Tema Yükle)
set -euo pipefail

THEME_DIR="$(cd "$(dirname "$0")" && pwd)"
WP_ROOT="$(cd "$THEME_DIR/.." && pwd)"
DIST="$WP_ROOT/dist"
SLUG="velocity-theme"

VERSION="$(grep -oE "^Version:[[:space:]]*[0-9.]+" "$THEME_DIR/style.css" | grep -oE "[0-9.]+" | head -1)"
mkdir -p "$DIST"
OUT="$DIST/$SLUG-$VERSION.zip"
rm -f "$OUT"

# WP tema zip'i: kök dizin tema slug'ı olmalı → geçici staging.
STAGE="$(mktemp -d)"
mkdir -p "$STAGE/$SLUG"
( cd "$THEME_DIR" && find . -type f \
    ! -name "build.sh" \
    ! -path "./dist/*" \
    ! -name ".DS_Store" \
    -print0 | while IFS= read -r -d '' f; do
      mkdir -p "$STAGE/$SLUG/$(dirname "$f")"
      cp "$f" "$STAGE/$SLUG/$f"
    done )

( cd "$STAGE" && zip -rq "$OUT" "$SLUG" )
rm -rf "$STAGE"

echo "✓ Paketlendi: $OUT ($(du -h "$OUT" | cut -f1))"
echo "  Kur: WP admin > Görünüm > Temalar > Yeni Ekle > Tema Yükle > bu .zip > Etkinleştir"
