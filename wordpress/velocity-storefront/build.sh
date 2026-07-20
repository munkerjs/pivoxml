#!/usr/bin/env bash
# Velocity Storefront eklentisini kuruluma hazır bir .zip'e paketler.
# Kullanım: bash wordpress/velocity-storefront/build.sh
# Çıktı: wordpress/dist/velocity-storefront-<sürüm>.zip  (WP admin > Eklentiler > Yeni Ekle > Yükle)
set -euo pipefail

PLUGIN_DIR="$(cd "$(dirname "$0")" && pwd)"
WP_ROOT="$(cd "$PLUGIN_DIR/.." && pwd)"
DIST="$WP_ROOT/dist"
SLUG="velocity-storefront"

VERSION="$(grep -oE "Version:[[:space:]]*[0-9.]+" "$PLUGIN_DIR/$SLUG.php" | grep -oE "[0-9.]+" | head -1)"
mkdir -p "$DIST"
OUT="$DIST/$SLUG-$VERSION.zip"
rm -f "$OUT"

# WP eklenti zip'i: kök dizin eklenti slug'ı olmalı → geçici bir staging'te kopyala.
STAGE="$(mktemp -d)"
mkdir -p "$STAGE/$SLUG"
# Yalnız eklenti dosyaları (build.sh, dist, gizli dosyalar hariç).
( cd "$PLUGIN_DIR" && find . -type f \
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
echo "  Kur: WP admin > Eklentiler > Yeni Ekle > Eklenti Yükle > bu .zip > Etkinleştir"
