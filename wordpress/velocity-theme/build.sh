#!/usr/bin/env bash
# Velocity Storefront temasını kuruluma hazır bir .zip'e paketler.
# Kullanım: bash wordpress/velocity-theme/build.sh
# Çıktı:
#   wordpress/dist/velocity-theme-<sürüm>.zip        (elle kurulum: Görünüm > Temalar > Tema Yükle)
#   apps/web/public/wp/velocity-theme-<sürüm>.zip    (SİHİRBAZIN KURDUĞU kopya — commit'lenir)
# Sürüm style.css'ten okunur ve apps/web/src/lib/storefront/theme.ts ile AYNI olmalıdır.
set -euo pipefail

THEME_DIR="$(cd "$(dirname "$0")" && pwd)"
WP_ROOT="$(cd "$THEME_DIR/.." && pwd)"
REPO_ROOT="$(cd "$WP_ROOT/.." && pwd)"
DIST="$WP_ROOT/dist"
PUBLIC_WP="$REPO_ROOT/apps/web/public/wp"
SLUG="velocity-theme"

# Sürümleri oku. `|| true`: eşleşme yoksa grep 1 döner ve `set -e` betiği ÇIKTISIZ öldürürdü —
# geliştirici hatayı görmeden bayat zip'le devam ederdi. Boşluğu aşağıda açıkça raporluyoruz.
# Desen ön-yayın etiketlerini de kabul eder (1.1.0-beta).
VERSION="$(sed -nE 's/^[[:space:]]*Version:[[:space:]]*([^[:space:]]+).*/\1/p' "$THEME_DIR/style.css" | head -1 || true)"
TS_FILE="$REPO_ROOT/apps/web/src/lib/storefront/theme.ts"
TS_VERSION="$(sed -nE 's/.*VELOCITY_THEME_VERSION[[:space:]]*=[[:space:]]*["'"'"']([^"'"'"']+)["'"'"'].*/\1/p' "$TS_FILE" | head -1 || true)"

if [ -z "$VERSION" ]; then
  echo "✗ style.css içinde 'Version:' satırı okunamadı." >&2
  exit 1
fi
if [ -z "$TS_VERSION" ]; then
  echo "✗ $TS_FILE içinde VELOCITY_THEME_VERSION okunamadı (biçim değişmiş olabilir)." >&2
  exit 1
fi
# Sürüm eşitliği: SaaS eklentiye bu sürümü bildirir; uyuşmazsa hedef site yanlış sürümü
# "zaten kurulu" sanıp güncellemeyi atlar → sessiz eski tema. Bu yüzden burada durduruyoruz.
if [ "$VERSION" != "$TS_VERSION" ]; then
  echo "✗ Sürüm uyuşmuyor: style.css=$VERSION, theme.ts=$TS_VERSION — ikisini eşitleyin." >&2
  exit 1
fi
# Çeviriler: kaynak metinler İNGİLİZCE, Türkçe .po/.mo ile gelir. .mo EKSİK veya BAYAT olursa
# müşteri siteleri bir anda İngilizce'ye döner → burada sessiz geçilmez.
for PO in "$THEME_DIR"/languages/*.po; do
  [ -e "$PO" ] || continue
  MO="${PO%.po}.mo"
  if command -v msgfmt >/dev/null 2>&1; then
    msgfmt --check --output-file="$MO" "$PO" || { echo "✗ Çeviri derlenemedi: $PO" >&2; exit 1; }
  elif [ ! -s "$MO" ]; then
    echo "✗ msgfmt yok ve $MO de yok — çeviriler pakete giremez (brew install gettext)." >&2
    exit 1
  elif [ "$PO" -nt "$MO" ]; then
    echo "✗ msgfmt yok ve $MO BAYAT (.po daha yeni) — Türkçe metinler eski kalırdı." >&2
    exit 1
  fi
done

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

# Çeviri gerçekten pakete girdi mi? (Girmezse site İngilizce açılır, kimse fark etmez.)
# NOT: `unzip -l | grep -q` KULLANILMAZ — grep -q ilk eşleşmede çıkar, unzip SIGPIPE alır ve
# `set -o pipefail` bunu hata sayar (eşleşme VARKEN bile başarısız görünür). grep -c tümünü okur.
MO_COUNT="$(unzip -l "$OUT" | grep -c "$SLUG/languages/.*\.mo" || true)"
if [ "${MO_COUNT:-0}" -lt 1 ]; then
  echo "✗ Pakette .mo çeviri yok — kurulum İngilizce açılırdı." >&2
  rm -f "$OUT"
  exit 1
fi

# Sihirbazın kurduğu kopya: hedef WordPress bunu HTTPS ile indirir (bkz. lib/storefront/theme.ts).
mkdir -p "$PUBLIC_WP"
rm -f "$PUBLIC_WP/$SLUG"-*.zip          # eski sürümü bırakma (public'te tek zip)
cp "$OUT" "$PUBLIC_WP/$SLUG-$VERSION.zip"

# Servis kopyası gerçekten yerinde mi? Yoksa SaaS var olmayan bir URL'i eklentiye bildirir
# (indirme 404 → tema kurulmaz). Sessiz geçmesin.
[ -s "$PUBLIC_WP/$SLUG-$VERSION.zip" ] || { echo "✗ Servis kopyası yazılamadı: $PUBLIC_WP/$SLUG-$VERSION.zip" >&2; exit 1; }

echo "✓ Paketlendi: $OUT ($(du -h "$OUT" | cut -f1))"
echo "✓ Servis kopyası: apps/web/public/wp/$SLUG-$VERSION.zip (commit'leyin — sihirbaz buradan kurar)"
echo "  Elle kurulum: WP admin > Görünüm > Temalar > Yeni Ekle > Tema Yükle > bu .zip > Etkinleştir"
