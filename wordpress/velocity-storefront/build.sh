#!/usr/bin/env bash
# Velocity Storefront eklentisini kuruluma hazır bir .zip'e paketler.
# Kullanım: bash wordpress/velocity-storefront/build.sh
# Çıktı:
#   wordpress/dist/velocity-storefront-<sürüm>.zip        (elle kurulum: Eklentiler > Yeni Ekle > Yükle)
#   apps/web/public/wp/velocity-storefront-<sürüm>.zip    (SİHİRBAZIN kurduğu kopya — commit'lenir; /self-update indirir)
# Sürüm velocity-storefront.php'ten okunur ve apps/web/src/lib/storefront/theme.ts (VELOCITY_PLUGIN_VERSION) ile AYNI olmalıdır.
set -euo pipefail

PLUGIN_DIR="$(cd "$(dirname "$0")" && pwd)"
WP_ROOT="$(cd "$PLUGIN_DIR/.." && pwd)"
REPO_ROOT="$(cd "$WP_ROOT/.." && pwd)"
DIST="$WP_ROOT/dist"
PUBLIC_WP="$REPO_ROOT/apps/web/public/wp"
SLUG="velocity-storefront"

VERSION="$(grep -oE "Version:[[:space:]]*[0-9.]+" "$PLUGIN_DIR/$SLUG.php" | grep -oE "[0-9.]+" | head -1)"
if [ -z "$VERSION" ]; then
  echo "✗ velocity-storefront.php içinde 'Version:' okunamadı." >&2
  exit 1
fi

# Sürüm eşitliği: SaaS eklentiye bu sürümü bildirir; uyuşmazsa hedef site yanlış sürümü "zaten kurulu"
# sanıp /self-update'i atlar → sessiz eski eklenti. Bu yüzden burada durduruyoruz.
TS_FILE="$REPO_ROOT/apps/web/src/lib/storefront/theme.ts"
TS_VERSION="$(sed -nE 's/.*VELOCITY_PLUGIN_VERSION[[:space:]]*=[[:space:]]*["'"'"']([^"'"'"']+)["'"'"'].*/\1/p' "$TS_FILE" | head -1 || true)"
if [ -z "$TS_VERSION" ]; then
  echo "✗ $TS_FILE içinde VELOCITY_PLUGIN_VERSION okunamadı (biçim değişmiş olabilir)." >&2
  exit 1
fi
if [ "$VERSION" != "$TS_VERSION" ]; then
  echo "✗ Sürüm uyuşmuyor: velocity-storefront.php=$VERSION, theme.ts(VELOCITY_PLUGIN_VERSION)=$TS_VERSION — ikisini eşitleyin." >&2
  exit 1
fi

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
    ! -path "./tests/*" \
    ! -name ".DS_Store" \
    -print0 | while IFS= read -r -d '' f; do
      mkdir -p "$STAGE/$SLUG/$(dirname "$f")"
      cp "$f" "$STAGE/$SLUG/$f"
    done )

( cd "$STAGE" && zip -rq "$OUT" "$SLUG" )
rm -rf "$STAGE"

# ZIP kökündeki klasör TAM olarak slug + ana dosya olmalı — /self-update doğrulaması buna dayanır.
# NOT: `grep -q` KULLANILMAZ — ilk eşleşmede çıkar, unzip SIGPIPE alır, `set -o pipefail` bunu hata sayar
# (eşleşme VARKEN bile başarısız görünür). grep -c tümünü okur.
PHP_IN_ZIP="$(unzip -l "$OUT" | grep -c "$SLUG/$SLUG\.php" || true)"
if [ "${PHP_IN_ZIP:-0}" -lt 1 ]; then
  echo "✗ Pakette $SLUG/$SLUG.php yok." >&2
  rm -f "$OUT"
  exit 1
fi

# Sihirbazın kurduğu kopya: hedef WordPress bunu HTTPS ile indirir (bkz. lib/storefront/theme.ts velocityPluginZipUrl).
mkdir -p "$PUBLIC_WP"
rm -f "$PUBLIC_WP/$SLUG"-*.zip          # eski sürümü bırakma (public'te tek zip)
cp "$OUT" "$PUBLIC_WP/$SLUG-$VERSION.zip"
[ -s "$PUBLIC_WP/$SLUG-$VERSION.zip" ] || { echo "✗ Servis kopyası yazılamadı: $PUBLIC_WP/$SLUG-$VERSION.zip" >&2; exit 1; }

echo "✓ Paketlendi: $OUT ($(du -h "$OUT" | cut -f1))"
echo "✓ Servis kopyası: apps/web/public/wp/$SLUG-$VERSION.zip (commit'leyin — sihirbaz /self-update ile kurar)"
echo "  Elle kurulum: WP admin > Eklentiler > Yeni Ekle > Eklenti Yükle > bu .zip > Etkinleştir"
